function folderNameOf(raw) {
  const name = String(raw || '').replace(/\s+/g, ' ').trim();
  return name.slice(0, 120);
}

async function driveAccessToken() {
  const refresh = String(process.env.GOOGLE_DRIVE_REFRESH_TOKEN || '').trim();
  const clientId = String(process.env.GOOGLE_OAUTH_CLIENT_ID || '').trim();
  const clientSecret = String(process.env.GOOGLE_OAUTH_CLIENT_SECRET || '').trim();
  if (!refresh || !clientId || !clientSecret) return '';
  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refresh,
    grant_type: 'refresh_token',
  });
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error_description || data.error || 'Drive icazəsi alınmadı');
    err.status = res.status;
    throw err;
  }
  return String(data.access_token || '');
}

export async function createTeacherDriveFolder(name) {
  const folderName = folderNameOf(name);
  if (!folderName) {
    const err = new Error('Müəllim adı lazımdır');
    err.status = 400;
    throw err;
  }
  const token = await driveAccessToken();
  if (!token) {
    const err = new Error('Drive qovluğu üçün Google OAuth açarı yoxdur');
    err.status = 503;
    throw err;
  }
  const parent = String(process.env.GOOGLE_DRIVE_PARENT_FOLDER_ID || '').trim();
  const metadata = {
    name: folderName,
    mimeType: 'application/vnd.google-apps.folder',
  };
  if (parent) metadata.parents = [parent];
  const existing = await findTeacherFolder(token, parent, folderName);
  const created = existing || await insertTeacherFolder(token, metadata);
  await ensureAnyoneCanAdd(token, created.id);
  return {
    id: created.id,
    name: created.name || folderName,
    url: `https://drive.google.com/drive/folders/${created.id}?usp=sharing`,
  };
}

function driveHeaders(token, json) {
  return {
    Authorization: `Bearer ${token}`,
    ...(json ? { 'Content-Type': 'application/json' } : {}),
  };
}

async function findTeacherFolder(token, parent, folderName) {
  const safe = folderName.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const parts = [
    `name = '${safe}'`,
    "mimeType = 'application/vnd.google-apps.folder'",
    'trashed = false',
  ];
  if (parent) parts.push(`'${parent}' in parents`);
  const q = encodeURIComponent(parts.join(' and '));
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&pageSize=1&supportsAllDrives=true&includeItemsFromAllDrives=true`,
    { headers: driveHeaders(token) },
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error?.message || 'Drive qovluğu axtarılmadı');
    err.status = res.status;
    throw err;
  }
  return data.files?.[0] || null;
}

async function insertTeacherFolder(token, metadata) {
  const res = await fetch('https://www.googleapis.com/drive/v3/files?fields=id,name&supportsAllDrives=true', {
    method: 'POST',
    headers: driveHeaders(token, true),
    body: JSON.stringify(metadata),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.id) {
    const err = new Error(data.error?.message || 'Drive qovluğu yaranmadı');
    err.status = res.status || 502;
    throw err;
  }
  return data;
}

async function ensureAnyoneCanAdd(token, fileId) {
  const list = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/permissions?fields=permissions(id,type,role)&supportsAllDrives=true`,
    { headers: driveHeaders(token) },
  );
  const listed = await list.json().catch(() => ({}));
  if (!list.ok) {
    const err = new Error(listed.error?.message || 'Qovluq icazəsi oxunmadı');
    err.status = list.status;
    throw err;
  }
  const anyone = (listed.permissions || []).find((item) => item.type === 'anyone');
  if (anyone?.role === 'writer') return;
  if (anyone?.id) {
    const patched = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/permissions/${encodeURIComponent(anyone.id)}?supportsAllDrives=true`,
      {
        method: 'PATCH',
        headers: driveHeaders(token, true),
        body: JSON.stringify({ role: 'writer' }),
      },
    );
    if (!patched.ok) {
      const body = await patched.json().catch(() => ({}));
      const err = new Error(body.error?.message || 'Qovluğa fayl əlavə etmək icazəsi verilmədi');
      err.status = patched.status;
      throw err;
    }
    return;
  }
  const share = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/permissions?supportsAllDrives=true`,
    {
      method: 'POST',
      headers: driveHeaders(token, true),
      body: JSON.stringify({ role: 'writer', type: 'anyone' }),
    },
  );
  if (!share.ok) {
    const shareBody = await share.json().catch(() => ({}));
    const err = new Error(shareBody.error?.message || 'Qovluq paylaşılmadı');
    err.status = share.status || 502;
    throw err;
  }
}

async function ensureAnyoneCanRead(token, fileId) {
  const list = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/permissions?fields=permissions(id,type,role)&supportsAllDrives=true`,
    { headers: driveHeaders(token) },
  );
  const listed = await list.json().catch(() => ({}));
  if (!list.ok) return;
  if ((listed.permissions || []).some((item) => item.type === 'anyone')) return;
  await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/permissions?supportsAllDrives=true`,
    {
      method: 'POST',
      headers: driveHeaders(token, true),
      body: JSON.stringify({ role: 'reader', type: 'anyone' }),
    },
  );
}

export async function placeExamPdf(name, fileId) {
  const folder = await createTeacherDriveFolder(name);
  const token = await driveAccessToken();
  const id = String(fileId || '').trim();
  if (!token || !id) return folder;
  const metaRes = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?fields=id,parents&supportsAllDrives=true`,
    { headers: driveHeaders(token) },
  );
  const meta = await metaRes.json().catch(() => ({}));
  if (!metaRes.ok || !meta.id) {
    const err = new Error('PDF bu qovluqda deyil. Faylı qovluğun içinə yükləyib onun linkini yapışdırın.');
    err.status = metaRes.status || 404;
    throw err;
  }
  let placedId = meta.id;
  if (!(meta.parents || []).includes(folder.id)) {
    const copyRes = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}/copy?fields=id&supportsAllDrives=true`,
      {
        method: 'POST',
        headers: driveHeaders(token, true),
        body: JSON.stringify({ parents: [folder.id] }),
      },
    );
    const copied = await copyRes.json().catch(() => ({}));
    if (!copyRes.ok || !copied.id) {
      const err = new Error(copied.error?.message || 'PDF qovluğun içinə əlavə olunmadı. Faylı birbaşa həmin qovluğa yükləyin.');
      err.status = copyRes.status || 502;
      throw err;
    }
    placedId = copied.id;
  }
  await ensureAnyoneCanRead(token, placedId);
  return { ...folder, fileId: placedId };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Yalnız POST' });
    return;
  }
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const folder = body.fileId
      ? await placeExamPdf(body.name, body.fileId)
      : await createTeacherDriveFolder(body.name);
    res.status(200).json(folder);
  } catch (err) {
    res.status(err.status || 500).json({ error: String(err.message || 'Drive qovluğu yaranmadı') });
  }
}
