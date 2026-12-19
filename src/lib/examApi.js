import API from '../api/axios';
import axios from 'axios';
import { localDb } from './localDb';
import { unwrapList, unwrapItem, unwrapOptions, unwrapPageMeta, uid, percent, resolveExamStatus, examPdfUrl, isOpenChoiceOption, errorMessage, isClientGeneratedExamId, questionSourceExamIds } from './utils';
import { driveFolderOpenUrl, isDriveMarkerQuestion, teacherDriveFolderUrl, wrapExamDescription, wrapTrialMessage } from './driveLinks';
import { examVisibility, withExamVisibility } from './examVisibility';
import { isPublicGroupCode, isPublicGroupName, PUBLIC_GROUP_CODE } from './publicGroup';
import { groupNeedsApproval, stripApprovalMark, studentMatchesGroup, withApprovalMark } from './groupApproval';
import { decorateTeacher, directoryRowFromUser, mergeTeacherDirectory } from './teacherMarketplace';
import { publicExamCatalogPathsForTeacher, PUBLIC_EXAM_CATALOG_PATHS, keepPublicCatalogExam, publicExamsOfTeacher } from './publicExams';
import { resolvedShareVisibility, studentCanSeeExam } from './syllabus';
import { examRankingEnabled } from './examKind';
import { examSortNewest } from './dailyTopicQuiz';
import { durationMinutesForQuestionCount } from './examDuration';
import { examKindOf, isLiveWeeklyExamId, isStudentWeeklyExam } from './weeklyMath';
import { parseQuestionImage, stripQuestionImage } from './questionImage';
import { pointsForDifficulty } from './questionDifficulty';
import { gradeExam, questionsHaveAnswerKeys } from './gradeExam';
import { publicWebOrigin } from './runtime';
import {
  isPractice,
  practiceRole,
  practiceFetchExams,
  practiceFetchExam,
  defaultStudentExams,
  practiceTeacherExams,
  practiceCreateExam,
  practiceUpdateExam,
  practiceDeleteExam,
  practiceQuestions,
  practiceAddQuestion,
  savePracticeQuestions,
  practiceStartExam,
  practiceSubmitExam,
  practiceSubmissions,
  practiceUser,
  practiceFindReview,
  practiceWeeklyRankingSource,
  PRACTICE_TEACHER_ID,
  practiceExamPeers,
  practiceOwnStudentIds,
  practiceGroupmates,
  practiceAdminTeachers,
} from './practice';

const FAST = { timeout: 20000 };

async function tryGet(url) {
  const res = await API.get(url, FAST);
  return res.data;
}

function withCounts(exams) {
  const submissions = localDb.getSubmissions();
  return exams.map((exam) => {
    const localCount = submissions.filter((s) => String(s.examId) === String(exam.id)).length;
    return {
      ...exam,
    teacherId: exam.teacherId ?? exam.TeacherId,
    teacherName: exam.teacherName || exam.TeacherName,
    visibility: examVisibility(exam),
    isPublic: examVisibility(exam) === 'public',
    kind: examKindOf(exam) || exam.kind || exam.Kind,
    rankingEnabled: exam.rankingEnabled ?? exam.RankingEnabled,
      subjectName: exam.subjectName || exam.subject || exam.SubjectName,
      totalQuestions: exam.totalQuestions ?? exam.questionCount ?? exam.TotalQuestions,
      durationMinutes: exam.durationMinutes ?? exam.DurationMinutes,
      startTime: exam.startTime || exam.StartTime,
      endTime: exam.endTime || exam.EndTime,
      status: resolveExamStatus(exam),
      submissionsCount: Math.max(exam.submissionsCount || 0, localCount),
    };
  });
}

export async function fetchSubjects() {
  if (isPractice()) return localDb.getSubjects();
  try {
    const data = await tryGet('/Subjects');
    const list = unwrapList(data).map((s) => ({
      id: s.id ?? s.subjectId,
      name: s.name || s.title || s.subjectName,
    })).filter((s) => s.id != null && s.name);
    if (list.length) {
      localDb.saveSubjects(list);
      return list;
    }
  } catch {
    /* local */
  }
  return localDb.getSubjects();
}

export async function requestPasswordSms({ email = '', phone = '' }) {
  const res = await API.post('/Auth/forgot-password', {
    email,
    phone,
    Email: email,
    Phone: phone,
  });
  return unwrapItem(res.data) || res.data;
}

export async function resetPasswordWithSms({ email = '', phone = '', code, newPassword }) {
  const res = await API.post('/Auth/reset-password', {
    email,
    phone,
    code,
    newPassword,
    Email: email,
    Phone: phone,
    Code: code,
    NewPassword: newPassword,
  });
  return unwrapItem(res.data) || res.data;
}

export async function createStudentAccount(payload) {
  const body = {
    fullName: payload.fullName,
    email: payload.email,
    userName: payload.userName,
    password: payload.password,
    groupName: payload.groupName,
    groupId: payload.groupId ? Number(payload.groupId) : null,
    firstName: payload.firstName,
    lastName: payload.lastName,
    fatherName: payload.fatherName,
    birthDate: payload.birthDate || null,
    contractStart: payload.contractStart || null,
    contractEnd: payload.contractEnd || null,
    photo: payload.photo || null,
    contractPhoto: payload.contractPhoto || null,
    closeAccess: Boolean(payload.closeAccess),
    phone: payload.phone || '',
  };
  const paths = ['/Users/students', '/Users/create-student', '/Users'];
  let lastError;
  for (const path of paths) {
    try {
      let res;
      try {
        res = await API.post(path, body);
      } catch (err) {
        if (err?.response?.status === 400 && body.phone) {
          const withoutPhone = { ...body };
          delete withoutPhone.phone;
          res = await API.post(path, withoutPhone);
        } else {
          throw err;
        }
      }
      const created = unwrapItem(res.data) || res.data;
      const createdId = created?.id ?? created?.Id;
      if (body.phone && createdId != null) localDb.setParentPhone(createdId, body.phone);
      return created;
    } catch (err) {
      lastError = err;
      const status = err?.response?.status;
      if (status !== 404 && status !== 405) throw err;
    }
  }
  throw lastError;
}

function mapGroup(g) {
  const rawSchedule = g.schedule || g.Schedule || '';
  const group = {
    id: g.id ?? g.Id,
    teacherId: g.teacherId ?? g.TeacherId ?? null,
    name: g.name || g.Name || '',
    number: g.number || g.Number || g.name || g.Name || '',
    schedule: rawSchedule,
    studentCount: g.studentCount ?? g.StudentCount ?? 0,
    createdAt: g.createdAt || g.CreatedAt,
    inviteCode: g.inviteCode || g.InviteCode || '',
    approvalRequired: g.approvalRequired,
    approvalMarked: /\[\[APPR:[01]\]\]/.test(rawSchedule),
  };
  return {
    ...group,
    schedule: stripApprovalMark(rawSchedule),
    approvalRequired: groupNeedsApproval(group),
  };
}

export const DUPLICATE_GROUP_MESSAGE = 'Bu adda qrup artıq var. Mövcud qrup əvəz olunmur.';

function groupNameKeys(g) {
  return [g?.name, g?.number]
    .map((v) => String(v || '').trim().toLowerCase())
    .filter(Boolean);
}

export function groupsShareName(a, b) {
  const left = groupNameKeys(a);
  const right = groupNameKeys(b);
  return left.some((key) => right.includes(key));
}

function duplicateGroupError() {
  const err = new Error(DUPLICATE_GROUP_MESSAGE);
  err.isDuplicateGroup = true;
  return err;
}

function findDuplicateGroup(list, payload) {
  return (list || []).find((g) => groupsShareName(g, payload));
}

export function mapStudent(u) {
  if (!u) return null;
  return {
    id: u.id ?? u.Id,
    fullName: u.fullName || u.FullName,
    email: u.email || u.Email,
    userName: u.userName || u.UserName,
    groupName: u.groupName || u.GroupName || '',
    groupId: u.groupId ?? u.GroupId,
    firstName: u.firstName || u.FirstName,
    lastName: u.lastName || u.LastName,
    fatherName: u.fatherName || u.FatherName,
    birthDate: u.birthDate || u.BirthDate,
    contractStart: u.contractStart || u.ContractStart,
    contractEnd: u.contractEnd || u.ContractEnd,
    photo: u.photo || u.Photo,
    contractPhoto: u.contractPhoto || u.ContractPhoto,
    isAccessEnabled: (u.isAccessEnabled ?? u.IsAccessEnabled) !== false,
    createdAt: u.createdAt || u.CreatedAt,
    position: u.position || u.Position || '',
    teachingSubject: u.teachingSubject || u.TeachingSubject || u.subject || u.Subject || localDb.getTeacherSubject(u.id ?? u.Id, u.email || u.Email) || '',
    bio: u.bio || u.Bio || u.about || u.About || u.aboutMe || u.AboutMe || localDb.getTeacherBio(u.id ?? u.Id) || '',
    phone: u.phone || u.Phone || localDb.getParentPhone(u.id ?? u.Id) || '',
    teacherId: u.teacherId ?? u.TeacherId ?? null,
    role: u.role || u.Role,
    trialMessage: u.trialMessage || u.TrialMessage || '',
    driveFolderUrl: teacherDriveFolderUrl(u) || localDb.getTeacherDriveFolder(u.id ?? u.Id),
  };
}

export function isJoinPending(u) {
  return String(u?.trialMessage || u?.TrialMessage || '').startsWith('JOINPENDING|');
}

export function isPendingApproval(u) {
  if (!u || u.isDeleted || u.IsDeleted) return false;
  if (isJoinPending(u)) return true;
  return (u.isAccessEnabled ?? u.IsAccessEnabled) === false;
}

export async function requestTeacherJoin(inviteCode) {
  const res = await API.post('/Groups/join-request', {
    inviteCode: String(inviteCode || '').trim(),
    InviteCode: String(inviteCode || '').trim(),
  });
  return unwrapItem(res.data) || res.data;
}

export async function rejectTeacherJoin(studentId) {
  const res = await API.post('/Groups/join-request/reject', {
    studentId: Number(studentId),
    StudentId: Number(studentId),
  });
  return unwrapItem(res.data) || res.data;
}

export function groupInviteSlug(group) {
  const code = String(group?.inviteCode || '').trim();
  if (code) return code;
  const id = Number(group?.id);
  if (Number.isFinite(id) && id > 0) return `g${id}`;
  return '';
}

export function groupInviteUrl(inviteCode, groupName = '', approvalRequired = true) {
  const code = String(inviteCode || '').trim();
  if (!code) return '';
  const params = new URLSearchParams();
  const name = String(groupName || '').trim();
  if (name) params.set('group', name);
  params.set('icaze', approvalRequired ? 'var' : 'yox');
  const query = params.toString();
  return `${publicWebOrigin()}/join/${encodeURIComponent(code)}${query ? `?${query}` : ''}`;
}

export async function fetchGroupInvite(code) {
  const res = await API.get(`/Groups/invite/${encodeURIComponent(code)}`, FAST);
  const data = unwrapItem(res.data) || res.data;
  return {
    inviteCode: data.inviteCode || data.InviteCode || code,
    groupName: data.groupName || data.GroupName || '',
    groupNumber: data.number || data.Number || '',
    teacherName: data.teacherName || data.TeacherName || '',
    teacherId: data.teacherId ?? data.TeacherId ?? null,
    groupId: data.groupId ?? data.GroupId ?? null,
    approvalRequired: data.approvalRequired ?? data.ApprovalRequired,
  };
}

export async function registerStudentInvite(payload) {
  const inviteCode = String(payload.inviteCode || '').trim();
  const firstName = String(payload.firstName || '').trim();
  const lastName = String(payload.lastName || '').trim();
  const fatherName = String(payload.fatherName || '').trim();
  const phone = String(payload.phone || '').trim();
  const email = String(payload.email || '').trim().toLowerCase();
  const password = String(payload.password || '');
  const independent = Boolean(payload.independent);
  const body = {
    inviteCode,
    InviteCode: inviteCode,
    firstName,
    lastName,
    fatherName,
    phone,
    email,
    password,
    FirstName: firstName,
    LastName: lastName,
    FatherName: fatherName,
    Phone: phone,
    Email: email,
    Password: password,
    role: 'Student',
    Role: 'Student',
    grade: payload.grade != null && payload.grade !== '' ? String(payload.grade) : undefined,
    Grade: payload.grade != null && payload.grade !== '' ? String(payload.grade) : undefined,
    independent,
    Independent: independent,
    isAccessEnabled: independent ? true : undefined,
    IsAccessEnabled: independent ? true : undefined,
    closeAccess: independent ? false : undefined,
    CloseAccess: independent ? false : undefined,
  };
  const codes = [inviteCode];
  if (isPublicGroupCode(inviteCode) || isPublicGroupName(inviteCode)) {
    ['g11', 'hamı', 'hami', 'umumi'].forEach((code) => {
      if (!codes.some((item) => item.toLowerCase() === code.toLowerCase())) codes.push(code);
    });
  }
  let lastErr;
  for (const code of codes) {
    try {
      const res = await API.post('/Auth/register-student', { ...body, inviteCode: code, InviteCode: code });
      return unwrapItem(res.data) || res.data;
    } catch (err) {
      lastErr = err;
      const msg = String(err?.response?.data?.message || '');
      if (!/etibarsız|silinib|invite/i.test(msg)) throw err;
    }
  }
  throw lastErr;
}

export async function registerOpenStudent(payload) {
  const firstName = String(payload.firstName || '').trim();
  const lastName = String(payload.lastName || '').trim();
  const fatherName = String(payload.fatherName || '').trim();
  const phone = String(payload.phone || '').trim();
  const email = String(payload.email || '').trim().toLowerCase();
  const password = String(payload.password || '');
  const position = String(payload.position || '').trim();
  const fullName = String(payload.fullName || [firstName, lastName].filter(Boolean).join(' ')).trim();
  return registerStudentInvite({
    inviteCode: payload.inviteCode || PUBLIC_GROUP_CODE,
    firstName,
    lastName,
    fatherName,
    phone,
    email,
    password,
    independent: true,
  });
}

export async function fetchOwnProfile() {
  if (isPractice()) return practiceUser(practiceRole() || 'Teacher');
  const res = await API.get('/Users/me', FAST);
  const me = unwrapItem(res.data) || res.data || {};
  const id = me.id ?? me.Id;
  const folder = teacherDriveFolderUrl(me) || localDb.getTeacherDriveFolder(id);
  if (folder && id) localDb.setTeacherDriveFolder(id, folder);
  return { ...me, driveFolderUrl: folder };
}

export async function updateOwnProfile(payload) {
  if (isPractice()) return { ...practiceUser(practiceRole() || 'Teacher'), ...payload };
  const res = await API.patch('/Users/me', payload);
  return unwrapItem(res.data) || res.data;
}

function currentTeacherId() {
  return currentUserSnapshot().scope;
}

function withoutHiddenGroups(teacherId, list) {
  const hidden = new Set(localDb.hiddenGroupIds(teacherId));
  return (list || []).filter((g) => !hidden.has(String(g.id)));
}

function mergeGroupsFromStudents(teacherId, list, students) {
  const rows = Array.isArray(list) ? [...list] : [];
  const seen = new Set(rows.map((g) => String(g.id)));
  const names = new Set(rows.flatMap((g) => [g.name, g.number].map((v) => String(v || '').trim().toLowerCase()).filter(Boolean)));
  (students || []).forEach((student) => {
    if (!studentBelongsToTeacher(student, teacherId, rows)) return;
    const label = String(student.groupName || '').trim();
    const gid = student.groupId;
    if (gid != null && gid !== '' && !seen.has(String(gid))) {
      seen.add(String(gid));
      rows.push({
        id: gid,
        teacherId,
        name: label || `Qrup ${gid}`,
        number: label || `g${gid}`,
        schedule: '',
        studentCount: 1,
        inviteCode: `g${gid}`,
        approvalRequired: true,
      });
      if (label) names.add(label.toLowerCase());
      return;
    }
    const key = label.toLowerCase();
    if (!label || names.has(key)) return;
    names.add(key);
    rows.push({
      id: `name:${key}`,
      teacherId,
      name: label,
      number: label,
      schedule: '',
      studentCount: 1,
      inviteCode: '',
      approvalRequired: true,
    });
  });
  return rows.map((g) => {
    const count = (students || []).filter((s) => studentBelongsToTeacher(s, teacherId, [g])).length;
    return count && !g.studentCount ? { ...g, studentCount: count } : { ...g, studentCount: Math.max(Number(g.studentCount) || 0, count) };
  });
}

export async function fetchGroups() {
  if (isPractice()) return [];
  const teacherId = currentTeacherId();
  const remembered = new Map(localDb.getGroups(teacherId).map((g) => [String(g.id), g.approvalRequired]));
  let list = [];
  try {
    const data = await tryGet('/Groups');
    list = unwrapList(data).map(mapGroup).map((g) => {
      const approvalRequired = g.approvalMarked
        ? g.approvalRequired
        : (remembered.get(String(g.id)) === false ? false : g.approvalRequired);
      const { approvalMarked, ...rest } = g;
      return { ...rest, approvalRequired };
    });
  } catch {
    list = localDb.getGroups(teacherId);
  }
  try {
    const students = (await fetchUsersByRole('Student')).map(mapStudent).filter(Boolean);
    list = mergeGroupsFromStudents(teacherId, list, students);
  } catch {
    /* qruplar API-dən gəlsə belə tələbə siyahısı olmaya bilər */
  }
  localDb.saveGroups(teacherId, list);
  return withoutHiddenGroups(teacherId, list);
}

export async function fetchGroupsForTeacher(teacherId) {
  if (!teacherId) return [];
  const data = await tryGet(`/Groups/teacher/${encodeURIComponent(teacherId)}`);
  return unwrapList(data).map(mapGroup).map(({ approvalMarked, ...rest }) => rest);
}

export async function createGroup(payload) {
  const teacherId = currentTeacherId();
  const approvalRequired = payload.approvalRequired !== false;
  const incoming = {
    name: String(payload.name || '').trim(),
    number: String(payload.number || payload.name || '').trim(),
    schedule: withApprovalMark(payload.schedule || '', approvalRequired),
    approvalRequired,
  };
  if (findDuplicateGroup(localDb.getGroups(teacherId).filter((g) => Number(g.id) > 0), incoming)) {
    throw duplicateGroupError();
  }
  try {
    const res = await API.post('/Groups', {
      name: incoming.name,
      number: incoming.number,
      schedule: incoming.schedule,
    }, FAST);
    const mapped = mapGroup(unwrapItem(res.data) || res.data);
    const { approvalMarked, ...group } = mapped;
    if (!approvalMarked) group.approvalRequired = incoming.approvalRequired;
    if (Number(group?.id) > 0) {
      localDb.unhideGroup(teacherId, group.id);
      const current = localDb.getGroups(teacherId);
      const next = [group, ...current.filter((g) => String(g.id) !== String(group.id) && Number(g.id) > 0)];
      localDb.saveGroups(teacherId, next);
      return group;
    }
    throw new Error('Qrup serverə yazıldı, amma ID qayıtmadı.');
  } catch (err) {
    if (err?.isDuplicateGroup) throw err;
    const status = err?.response?.status;
    if (status === 409) throw duplicateGroupError();
    throw err;
  }
}

export async function ensureGroupOnServer(group) {
  if (Number(group?.id) > 0) {
    return { ...group, inviteCode: group.inviteCode || `g${group.id}` };
  }
  return createGroup({
    name: group?.name || group?.number,
    number: group?.number || group?.name,
    schedule: group?.schedule || '',
    approvalRequired: groupNeedsApproval(group),
  });
}

export async function releasePendingTeachers() {
  if (isPractice()) return;
  const snap = currentUserSnapshot();
  if (snap.role !== 'Admin') return;
  let teachers = [];
  try {
    teachers = unwrapList((await API.get('/Users', { params: { role: 'Teacher', includeDeleted: false } })).data)
      .filter(isPendingApproval);
  } catch {
    return;
  }
  for (const teacher of teachers) {
    if (!teacher.id || localDb.isTeacherSidelined(teacher.id)) continue;
    const msg = String(teacher.trialMessage || teacher.TrialMessage || '');
    if (/kənarlaşdır/i.test(msg)) continue;
    try {
      await setStudentAccess(teacher.id, true);
      await updateTeacherTrial(teacher.id, {
        firstName: teacher.firstName,
        lastName: teacher.lastName,
        phone: teacher.phone,
        billingPlan: teacher.billingPlan || teacher.BillingPlan || 'Monthly',
        trialMessage: teacher.trialMessage || 'Hesab aktivdir.',
      }).catch(() => {});
    } catch {
      /* növbəti açılışda yenidən cəhd */
    }
  }
}

export async function releaseOpenGroupStudents() {
  if (isPractice()) return;
  const snap = currentUserSnapshot();
  const admin = snap.role === 'Admin';
  if (snap.role !== 'Teacher' && !admin) return;
  let groups = [];
  try {
    groups = (await fetchGroups()).filter((g) => (
      admin
        ? (isPublicGroupName(g.name) || isPublicGroupName(g.number) || isPublicGroupCode(g.number) || isPublicGroupCode(g.inviteCode))
        : !groupNeedsApproval(g)
    ));
  } catch {
    groups = [];
  }
  const waiting = (await fetchStudents()).filter((student) => {
    if (!isPendingApproval(student)) return false;
    const label = student.groupName;
    if (isPublicGroupName(label) || isPublicGroupCode(label)) return true;
    return groups.some((group) => studentMatchesGroup(student, group));
  });
  for (const student of waiting) {
    try {
      await setStudentAccess(student.id, true);
    } catch {
      /* növbəti açılışda yenidən cəhd */
    }
  }
}

export async function deleteGroup(id) {
  const teacherId = currentTeacherId();
  localDb.hideGroup(teacherId, id);
  const numeric = Number(id);
  if (Number.isFinite(numeric) && numeric > 0) {
    const attempts = [
      () => API.post('/Groups/remove', { id: numeric }, FAST),
      () => API.post('/Groups/delete', { id: numeric }, FAST),
      () => API.post(`/Groups/${id}/delete`, { id: numeric }, FAST),
      () => API.delete(`/Groups/${id}`, FAST),
    ];
    for (const send of attempts) {
      try {
        await send();
        break;
      } catch (err) {
        const status = err?.response?.status;
        if (status && ![401, 403, 404, 405].includes(status)) throw err;
      }
    }
  }
  const next = withoutHiddenGroups(teacherId, localDb.getGroups(teacherId).filter((g) => String(g.id) !== String(id)));
  localDb.saveGroups(teacherId, next);
  return next;
}

export async function fetchGroup(id) {
  try {
    const res = await API.get(`/Groups/${id}`, FAST);
    const mapped = mapGroup(unwrapItem(res.data) || res.data);
    const { approvalMarked, ...group } = mapped;
    if (!approvalMarked) {
      const local = localDb.getGroups(currentTeacherId()).find((g) => String(g.id) === String(id));
      if (local?.approvalRequired === false) group.approvalRequired = false;
    }
    return group;
  } catch (err) {
    const local = localDb.getGroups(currentTeacherId()).find((g) => String(g.id) === String(id));
    if (local) return local;
    throw err;
  }
}

export function studentBelongsToTeacher(student, teacherId, groups = []) {
  if (!student || teacherId == null || teacherId === '') return false;
  if (student.teacherId != null && String(student.teacherId) === String(teacherId)) return true;
  return (groups || []).some((group) => {
    if (student.groupId != null && String(student.groupId) === String(group.id)) return true;
    const keys = [group.number, group.name].map((v) => String(v || '').trim().toLowerCase()).filter(Boolean);
    return keys.includes(String(student.groupName || '').trim().toLowerCase());
  });
}

export async function fetchGroupmates(user) {
  if (!user?.id) return [];
  if (user.practice) return practiceGroupmates();
  const groupName = String(user.groupName || '').trim().toLowerCase();
  const groupId = user.groupId;
  if (!groupName && (groupId == null || groupId === '')) return [];
  try {
    const list = (await fetchUsersByRole('Student')).map(mapStudent).filter(Boolean);
    return list.filter((student) => {
      if (String(student.id) === String(user.id)) return false;
      if (groupId != null && groupId !== '' && student.groupId != null && String(student.groupId) === String(groupId)) return true;
      const name = String(student.groupName || '').trim().toLowerCase();
      return Boolean(groupName && name === groupName);
    });
  } catch {
    return [];
  }
}

export async function fetchStudents() {
  if (isPractice()) return [];
  const list = (await fetchUsersByRole('Student')).map(mapStudent).filter(Boolean);
  const snap = currentUserSnapshot();
  if (snap.role === 'Teacher' && snap.id) {
    let groups = localDb.getGroups(snap.id);
    if (!groups.length) {
      try { groups = await fetchGroups(); } catch { groups = []; }
    }
    return list.filter((s) => studentBelongsToTeacher(s, snap.id, groups));
  }
  return list;
}

export async function fetchOwnStudentIdsForTeacher(teacherId) {
  const ids = new Set(localDb.getStudents(teacherId).map((s) => String(s.id)));
  if (isPractice()) {
    practiceOwnStudentIds(teacherId).forEach((id) => ids.add(String(id)));
    return ids;
  }
  if (teacherId) {
    try {
      (await fetchUsersByRole('Student')).map(mapStudent).filter(Boolean).forEach((s) => {
        if (s?.id != null && String(s.teacherId ?? s.TeacherId ?? '') === String(teacherId)) {
          ids.add(String(s.id));
        }
      });
    } catch {
      /* ignore */
    }
  }
  return ids;
}

export async function fetchUserById(id) {
  const res = await API.get(`/Users/${id}`, FAST);
  return mapStudent(unwrapItem(res.data) || res.data);
}

export async function setStudentAccess(id, enabled) {
  const res = await API.patch(`/Users/${id}/access`, { enabled });
  return unwrapItem(res.data) || res.data;
}

export function normalizePersonName(value) {
  return String(value || '')
    .trim()
    .toLocaleLowerCase('az')
    .replace(/\s+/g, ' ');
}

export async function findProfileConflict({ userId, fullName, email }) {
  const load = async (role) => {
    try {
      return (await fetchUsersByRole(role)).map(mapStudent).filter(Boolean);
    } catch {
      return [];
    }
  };
  const people = [...(await load('Student')), ...(await load('Teacher'))];
  const others = people.filter((row) => String(row.id) !== String(userId));
  const mail = String(email || '').trim().toLowerCase();
  const name = normalizePersonName(fullName);
  const emailTaken = Boolean(mail) && others.some((row) => String(row.email || '').trim().toLowerCase() === mail);
  const nameTaken = Boolean(name) && others.some((row) => (
    normalizePersonName(row.fullName || [row.firstName, row.lastName, row.fatherName].filter(Boolean).join(' ')) === name
  ));
  return { emailTaken, nameTaken };
}

export async function updateStudentProfile(id, payload) {
  const fullName = String(payload.fullName || [payload.firstName, payload.lastName, payload.fatherName].filter(Boolean).join(' ')).trim();
  const body = {
    firstName: payload.firstName,
    lastName: payload.lastName,
    fatherName: payload.fatherName ?? '',
    fullName,
    FullName: fullName,
    FirstName: payload.firstName,
    LastName: payload.lastName,
    FatherName: payload.fatherName ?? '',
  };
  if (payload.email != null) {
    const email = String(payload.email).trim();
    body.email = email;
    body.Email = email;
  }
  if (payload.phone != null) {
    body.phone = String(payload.phone).trim();
    body.Phone = body.phone;
  }
  const send = async (data) => {
    const paths = [`/Users/${id}/profile`, `/Users/${id}`];
    let lastErr;
    for (const path of paths) {
      try {
        const res = await API.patch(path, data);
        return mapStudent(unwrapItem(res.data) || res.data);
      } catch (err) {
        const status = err?.response?.status;
        lastErr = err;
        if (status === 404 || status === 405) {
          try {
            const res = await API.put(path, data);
            return mapStudent(unwrapItem(res.data) || res.data);
          } catch (putErr) {
            lastErr = putErr;
            continue;
          }
        }
        if (status === 409) throw err;
        if (status && status !== 404 && status !== 405) continue;
      }
    }
    if (lastErr) throw lastErr;
    return null;
  };
  try {
    const saved = await send(body);
    if (payload.phone != null) localDb.setParentPhone(id, payload.phone);
    return saved;
  } catch (err) {
    if (err?.response?.status === 400 && body.phone != null) {
      const saved = await send({
        firstName: body.firstName,
        lastName: body.lastName,
        fatherName: body.fatherName,
      });
      localDb.setParentPhone(id, payload.phone);
      return saved;
    }
    throw err;
  }
}

export async function createTeacherAccount(payload) {
  const body = {
    firstName: payload.firstName,
    lastName: payload.lastName,
    fullName: `${payload.firstName || ''} ${payload.lastName || ''}`.trim(),
    email: payload.email,
    phone: payload.phone,
    userName: payload.userName,
    password: payload.password,
    trialEndsAt: payload.trialEndsAt,
    trialStartsAt: payload.trialStartsAt,
    billingPlan: payload.billingPlan,
    trialDays: payload.trialDays,
    trialMessage: wrapTrialMessage(payload.trialMessage, payload.driveFolderUrl),
    aiEnabled: payload.aiEnabled === true,
    AiEnabled: payload.aiEnabled === true,
    driveFolderUrl: driveFolderOpenUrl(payload.driveFolderUrl),
    DriveFolderUrl: driveFolderOpenUrl(payload.driveFolderUrl),
  };
  const compact = {
    firstName: body.firstName,
    lastName: body.lastName,
    fullName: body.fullName,
    email: body.email,
    phone: body.phone,
    userName: body.userName,
    password: body.password,
    trialEndsAt: body.trialEndsAt,
    trialStartsAt: body.trialStartsAt,
    billingPlan: body.billingPlan,
    trialMessage: body.trialMessage,
    driveFolderUrl: body.driveFolderUrl,
  };
  const paths = ['/Users/teachers', '/Users/create-teacher'];
  let lastError;
  for (const path of paths) {
    for (const data of [body, compact]) {
      try {
        const res = await API.post(path, data);
        const created = unwrapItem(res.data) || res.data;
        const folder = driveFolderOpenUrl(payload.driveFolderUrl);
        if (folder && created?.id) localDb.setTeacherDriveFolder(created.id, folder);
        return created;
      } catch (err) {
        lastError = err;
        const status = err?.response?.status;
        if (status === 400) continue;
        if (status !== 404 && status !== 405) throw err;
        break;
      }
    }
  }
  throw lastError;
}

export async function updateTeacherTrial(id, payload) {
  const body = {
    firstName: payload.firstName,
    lastName: payload.lastName,
    phone: payload.phone,
    trialStartsAt: payload.trialStartsAt,
    trialEndsAt: payload.trialEndsAt,
    billingPlan: payload.billingPlan,
    trialDays: payload.trialDays,
    trialMessage: wrapTrialMessage(payload.trialMessage, payload.driveFolderUrl),
    aiEnabled: payload.aiEnabled,
    AiEnabled: payload.aiEnabled,
    driveFolderUrl: driveFolderOpenUrl(payload.driveFolderUrl),
    DriveFolderUrl: driveFolderOpenUrl(payload.driveFolderUrl),
  };
  const compact = {
    firstName: payload.firstName,
    lastName: payload.lastName,
    phone: payload.phone,
    trialStartsAt: payload.trialStartsAt,
    billingPlan: payload.billingPlan,
    trialMessage: wrapTrialMessage(payload.trialMessage, payload.driveFolderUrl),
    driveFolderUrl: driveFolderOpenUrl(payload.driveFolderUrl),
  };
  let lastError;
  for (const data of [body, compact]) {
    try {
      const res = await API.patch(`/Users/${id}/trial`, data);
      const updated = unwrapItem(res.data) || res.data;
      if (payload.aiEnabled != null) localDb.setTeacherAi(id, payload.aiEnabled === true);
      const folder = driveFolderOpenUrl(payload.driveFolderUrl);
      if (payload.driveFolderUrl != null) localDb.setTeacherDriveFolder(id, folder);
      return updated;
    } catch (err) {
      lastError = err;
      if (err?.response?.status !== 400) throw err;
    }
  }
  throw lastError;
}

export async function setTeacherAiEnabled(id, enabled) {
  localDb.setTeacherAi(id, enabled);
  const body = { aiEnabled: enabled, AiEnabled: enabled };
  try {
    const res = await API.patch(`/Users/${id}/trial`, body);
    return unwrapItem(res.data) || res.data || { id, aiEnabled: enabled };
  } catch (err) {
    const status = err?.response?.status;
    if (status === 404 || status === 405 || status === 400) {
      try {
        const res = await API.patch(`/Users/${id}`, body);
        return unwrapItem(res.data) || res.data || { id, aiEnabled: enabled };
      } catch {
        return { id, aiEnabled: enabled };
      }
    }
    throw err;
  }
}

export async function deleteStudentAccount(id) {
  const res = await API.delete(`/Users/${id}`);
  return unwrapItem(res.data) || res.data;
}

export async function restoreStudentAccount(id) {
  const res = await API.post(`/Users/${id}/restore`);
  return unwrapItem(res.data) || res.data;
}

export async function createSubject(name) {
  const trimmed = name.trim();
  if (isPractice()) return localDb.addSubject(trimmed);
  try {
    const res = await API.post('/Subjects', { name: trimmed, Name: trimmed }, FAST);
    const item = unwrapItem(res.data) || {};
    const subject = {
      id: item.id ?? item.subjectId ?? Date.now(),
      name: item.name || item.title || trimmed,
    };
    const existing = localDb.getSubjects();
    if (!existing.some((s) => String(s.id) === String(subject.id))) {
      localDb.saveSubjects([...existing, subject]);
    }
    return subject;
  } catch {
    return localDb.addSubject(trimmed);
  }
}

export function examOwnerId(exam) {
  if (!exam) return null;
  const tid = exam.teacherId ?? exam.TeacherId;
  return tid == null || tid === '' ? null : tid;
}

function currentUserSnapshot() {
  try {
    const raw = localStorage.getItem('user');
    if (!raw) return { role: null, scope: null, id: null };
    const user = JSON.parse(raw);
    const role = user.role || user.Role;
    const id = user.id || user.userId || null;
    if (role === 'Admin' || role === 0 || role === '0') return { role: 'Admin', scope: null, id };
    if (role === 'Teacher' || role === 1 || role === '1') {
      return { role: 'Teacher', scope: id || user.teacherId || null, id };
    }
    return { role: 'Student', scope: user.teacherId ?? user.TeacherId ?? null, id };
  } catch {
    return { role: null, scope: null, id: null };
  }
}

function visibleForCurrentUser(exams) {
  const { role, scope, id } = currentUserSnapshot();
  if (role === 'Admin') return exams;
  if (role === 'Teacher') {
    if (scope == null) return [];
    return exams.filter((exam) => String(examOwnerId(exam)) === String(scope));
  }
  const user = { id, role: 'Student', teacherId: scope };
  return exams.filter((exam) => studentCanSeeExam(user, exam)).map(withExamVisibility);
}

export async function fetchExams() {
  if (isPractice()) return practiceFetchExams();
  let remoteOk = false;
  let remote = [];
  try {
    const data = await tryGet('/Exams');
    remote = unwrapList(data);
    remoteOk = true;
  } catch {
    remote = [];
  }

  // Do not merge the shared localStorage exam cache when the API answered —
  // that cache is per-browser, not per-teacher, and leaked other teachers' exams.
  const source = remoteOk ? remote : localDb.getExams();
  const mergedSource = remoteOk
    ? [...source, ...localDb.getExams().filter((e) => !source.some((r) => String(r.id ?? r.Id) === String(e.id)))]
    : source;
  const list = withCounts(mergedSource.filter((exam) => exam?.id != null).sort((a, b) => {
    const da = new Date(b.createdAt || 0).getTime();
    const db = new Date(a.createdAt || 0).getTime();
    return da - db;
  }));
  return visibleForCurrentUser(list);
}

async function collectTeacherExams(teacherId) {
  if (!teacherId) return [];
  if (isPractice()) {
    const listed = [...defaultStudentExams(), ...practiceTeacherExams()];
    const map = new Map();
    listed.forEach((exam) => {
      if (exam?.id != null) map.set(String(exam.id), exam);
    });
    return Array.from(map.values())
      .filter((e) => String(e.teacherId) === String(teacherId) || (String(teacherId) === 'demo' && String(e.teacherId) === 'demo'))
      .map((exam) => withExamVisibility(exam))
      .filter((exam) => resolveExamStatus(exam) !== 'Draft');
  }
  let remote = [];
  try {
    const data = await tryGet(`/Exams?teacherId=${encodeURIComponent(teacherId)}`);
    remote = unwrapList(data);
  } catch {
    remote = [];
  }
  const local = localDb.getExams().filter((e) => String(examOwnerId(e)) === String(teacherId));
  const map = new Map();
  [...remote, ...local].forEach((exam) => {
    const stamped = { ...exam, teacherId: examOwnerId(exam) ?? teacherId };
    const item = withCounts([stamped])[0];
    if (item?.id != null) map.set(String(item.id), withExamVisibility(item));
  });
  return Array.from(map.values()).filter((e) => resolveExamStatus(e) !== 'Draft');
}

async function tryExamLists(urls) {
  const rows = [];
  await Promise.all((urls || []).map(async (url) => {
    try {
      rows.push(...unwrapList(await tryGet(url)));
    } catch {
      /* live host may 401/403/404 this catalog route */
    }
  }));
  return rows;
}

export async function fetchListedExamsForTeacher(teacherId) {
  return collectTeacherExams(teacherId);
}

export async function fetchPublicExamsForTeacher(teacherId) {
  if (!teacherId) return [];
  const listed = await collectTeacherExams(teacherId);
  let extra = [];
  if (!isPractice()) {
    extra = await tryExamLists(publicExamCatalogPathsForTeacher(teacherId));
    try {
      extra.push(
        ...unwrapList(await tryGet('/Exams?pageSize=50')).filter((exam) => String(examOwnerId(exam)) === String(teacherId)),
      );
    } catch {
      /* student GET /Exams may be 401/403 or only the caller's papers */
    }
  }
  const map = new Map();
  [...listed, ...extra].forEach((exam) => {
    const stamped = { ...exam, teacherId: examOwnerId(exam) ?? teacherId };
    const item = withCounts([stamped])[0];
    if (item?.id != null) map.set(String(item.id), withExamVisibility(item));
  });
  return publicExamsOfTeacher(Array.from(map.values()), teacherId).sort(examSortNewest);
}

export async function fetchTeacherPublicProfile(teacherId, directory = null) {
  if (!teacherId) return null;
  const teachers = directory || await fetchTeacherDirectory().catch(() => []);
  const fromDir = (teachers || []).find((t) => String(t.id) === String(teacherId)) || null;
  let remote = null;
  if (!isPractice()) {
    const paths = [`/Users/${encodeURIComponent(teacherId)}/profile`, `/Users/${encodeURIComponent(teacherId)}`];
    for (const path of paths) {
      try {
        remote = mapStudent(unwrapItem(await tryGet(path)) || {});
        if (remote?.id != null || remote?.fullName) break;
      } catch {
        remote = null;
      }
    }
  }
  const local = localDb.getPublicTeachers().find((t) => String(t.id) === String(teacherId)) || null;
  const storedBio = localDb.getTeacherBio(teacherId);
  return directoryRowFromUser({
    ...(fromDir || {}),
    ...(local || {}),
    ...(remote || {}),
    id: remote?.id ?? fromDir?.id ?? local?.id ?? teacherId,
    bio: remote?.bio || fromDir?.bio || local?.bio || storedBio || '',
  });
}

export async function fetchMarketplaceTeachers() {
  const teachers = await fetchTeacherDirectory();
  let submissions = isPractice() ? practiceSubmissions() : localDb.getSubmissions();
  if (isPractice() && !submissions.length) {
    submissions = [
      { examId: 'demo-math', percent: 88 },
      { examId: 'demo-az', percent: 74 },
      { examId: 'demo-locked', percent: 91 },
      { examId: 'demo-locked', percent: 67 },
    ];
  }
  const rows = await Promise.all(
    teachers.map(async (teacher) => {
      const exams = await fetchListedExamsForTeacher(teacher.id).catch(() => []);
      return decorateTeacher(teacher, exams, submissions);
    }),
  );
  return rows;
}

export async function fetchAllPublicExams() {
  if (isPractice()) {
    const listed = [...practiceFetchExams(), ...defaultStudentExams(), ...practiceTeacherExams()];
    const map = new Map();
    listed.forEach((exam) => {
      const vis = withExamVisibility(exam);
      if (!keepPublicCatalogExam(vis)) return;
      map.set(String(vis.id), vis);
    });
    return Array.from(map.values()).sort(examSortNewest);
  }
  const teachers = await fetchTeacherDirectory().catch(() => []);
  const names = new Map(teachers.map((t) => [String(t.id), t.fullName]));
  const remote = await tryExamLists([
    ...PUBLIC_EXAM_CATALOG_PATHS,
    '/Exams?pageSize=50',
    '/Exams',
  ]);
  const perTeacher = (await Promise.all(
    teachers.map((t) => fetchPublicExamsForTeacher(t.id).catch(() => [])),
  )).flat();
  const local = localDb.getExams();
  const map = new Map();
  [...remote, ...perTeacher, ...local].forEach((exam) => {
    const item = withCounts([exam])[0];
    if (item?.id == null) return;
    const vis = withExamVisibility(item);
    if (!keepPublicCatalogExam(vis)) return;
    const owner = String(examOwnerId(vis) ?? '');
    map.set(String(vis.id), {
      ...vis,
      teacherName: vis.teacherName || names.get(owner) || vis.TeacherName || '',
    });
  });
  return Array.from(map.values()).sort(examSortNewest);
}

function currentTeacherScope() {
  return currentUserSnapshot().scope;
}

function toLocalExam(payload, created = {}, source = 'remote') {
  return {
    id: created.id ?? created.examId ?? created.Id ?? uid('exam'),
    title: created.title || created.Title || payload.title,
    subjectId: created.subjectId || created.SubjectId || payload.subjectId,
    subjectName: created.subjectName || created.SubjectName || payload.subjectName,
    totalQuestions: created.totalQuestions || created.TotalQuestions || payload.totalQuestions,
    durationMinutes: created.durationMinutes || created.DurationMinutes || payload.durationMinutes,
    description: created.description || created.Description || payload.description,
    teacherId: created.teacherId ?? created.TeacherId ?? payload.teacherId ?? currentTeacherScope(),
    createdAt: created.createdAt || created.CreatedAt || new Date().toISOString(),
    startTime: created.startTime || created.StartTime || payload.startTime,
    endTime: created.endTime || created.EndTime || payload.endTime,
    submissionsCount: created.submissionsCount || 0,
    isAiGenerated: created.isAiGenerated === true || created.IsAiGenerated === true || payload.isAiGenerated === true,
    pdfFileUrl: created.pdfFileUrl || created.PdfFileUrl || payload.pdfFileUrl || '',
    pdfFilePath: created.pdfFilePath || created.PdfFilePath || payload.pdfFilePath || payload.pdfFileUrl || '',
    visibility: examVisibility({ ...payload, ...created }),
    isPublic: examVisibility({ ...payload, ...created }) === 'public',
    kind: created.kind || created.Kind || payload.kind,
    rankingEnabled: created.rankingEnabled ?? created.RankingEnabled ?? payload.rankingEnabled,
    status: resolveExamStatus({
      ...created,
      startTime: created.startTime || created.StartTime || payload.startTime,
      endTime: created.endTime || created.EndTime || payload.endTime,
      status: created.status || created.Status || payload.status || (payload.isDraft ? 'Draft' : 'Live'),
    }),
    source,
  };
}

export async function createExam(payload) {
  if (isPractice()) {
    const vis = resolvedShareVisibility(payload, payload.visibility === 'public' || payload.isPublic === true);
    return practiceCreateExam({ ...payload, visibility: vis, isPublic: vis === 'public' });
  }
  const vis = resolvedShareVisibility(payload, payload.visibility === 'public' || payload.isPublic === true);
  const totalQuestions = Number(payload.totalQuestions) || 10;
  const durationMinutes = Number(payload.durationMinutes) > 0
    ? Number(payload.durationMinutes)
    : durationMinutesForQuestionCount(totalQuestions);
  const bodies = [
    {
      title: payload.title,
      totalQuestions,
      durationMinutes,
      teacherId: payload.teacherId,
      subjectId: payload.subjectId,
      subjectName: payload.subjectName,
      startTime: payload.startTime,
      endTime: payload.endTime,
      isDraft: payload.isDraft === true,
      status: payload.status,
      isAiGenerated: payload.isAiGenerated === true,
      pdfFileUrl: payload.pdfFileUrl,
      pdfFilePath: payload.pdfFilePath || payload.pdfFileUrl,
      description: wrapExamDescription(payload.description, payload.pdfFileUrl, vis),
      isPublic: vis === 'public',
      visibility: vis,
      kind: payload.kind,
      rankingEnabled: payload.rankingEnabled,
    },
    {
      Title: payload.title,
      Description: payload.description,
      TotalQuestions: totalQuestions,
      DurationMinutes: durationMinutes,
      TeacherId: payload.teacherId,
      SubjectId: payload.subjectId,
      SubjectName: payload.subjectName,
      StartTime: payload.startTime,
      EndTime: payload.endTime,
      IsDraft: payload.isDraft === true,
      Status: payload.status,
      IsAiGenerated: payload.isAiGenerated === true,
      PdfFileUrl: payload.pdfFileUrl,
      PdfFilePath: payload.pdfFilePath || payload.pdfFileUrl,
      Description: wrapExamDescription(payload.description, payload.pdfFileUrl, vis),
      IsPublic: vis === 'public',
      Visibility: vis,
      Kind: payload.kind,
      RankingEnabled: payload.rankingEnabled,
    },
    {
      name: payload.title,
      Name: payload.title,
      subjectId: payload.subjectId,
      SubjectId: payload.subjectId,
      durationMinutes,
      questionCount: totalQuestions,
    },
  ];

  for (const body of bodies) {
    try {
      const res = await API.post('/Exams', body, FAST);
      const created = unwrapItem(res.data) || res.data || {};
      const exam = toLocalExam(payload, created, 'remote');
      localDb.upsertExam(exam);
      if (exam.id) localDb.setExamVisibility(exam.id, examVisibility(exam));
      return exam;
    } catch {
      /* try next contract */
    }
  }

  const localExam = toLocalExam(payload, {}, 'local');
  localDb.upsertExam(localExam);
  if (localExam.id) localDb.setExamVisibility(localExam.id, examVisibility(localExam));
  return localExam;
}

function questionToAddPayload(q) {
  const options = (q?.options || q?.Options || []).map((opt) => ({
    optionText: opt.optionText || opt.OptionText || opt.text || opt.Text || '',
    isCorrect: Boolean(opt.isCorrect ?? opt.IsCorrect),
  }));
  return {
    text: q?.text || q?.Text || '',
    imageUrl: q?.imageUrl || q?.ImageUrl || null,
    ImageUrl: q?.imageUrl || q?.ImageUrl || null,
    points: Number(q?.points ?? q?.Points ?? 1) || 1,
    type: q?.type || q?.Type || 'SingleChoice',
    inputKind: q?.inputKind || q?.InputKind || 'Choice',
    difficultyLevel: q?.difficultyLevel || q?.DifficultyLevel,
    options,
    correctText: q?.correctText || q?.CorrectText || '',
  };
}

export async function attachQuestionsToExam(examId, questions) {
  const paper = paperQuestionsOf(questions).filter((q) => String(q?.text || q?.Text || '').trim());
  if (!examId || !paper.length) return [];
  if (isPractice() || isClientGeneratedExamId(examId)) {
    if (isPractice()) savePracticeQuestions(examId, paper);
    localDb.saveQuestions(examId, paper);
    return paper;
  }
  const existing = paperQuestionsOf(await fetchQuestions(examId).catch(() => []));
  if (existing.length) {
    localDb.saveQuestions(examId, existing);
    return existing;
  }
  for (const q of paper) {
    try {
      await addQuestion(examId, questionToAddPayload(q));
    } catch {
      /* try next question / contract */
    }
  }
  const next = paperQuestionsOf(await fetchQuestions(examId).catch(() => []));
  if (next.length) {
    localDb.saveQuestions(examId, next);
    return next;
  }
  localDb.saveQuestions(examId, paper);
  return [];
}

function normalizeBankTopics(raw) {
  if (Array.isArray(raw)) {
    return raw.map((row) => String(row || '').trim()).filter(Boolean);
  }
  return String(raw || '')
    .split(/[;,\n]+/)
    .map((row) => row.trim())
    .filter(Boolean);
}

export async function copyFromBank(examId, quota = {}) {
  if (isPractice()) {
    return {
      examId,
      added: 0,
      copiedQnums: [],
      warnings: ['Practice rejimində bankdan kopyalama yoxdur.'],
    };
  }
  // API Topics = List<string>; string göndərmək 400 BadRequest verir.
  const topics = normalizeBankTopics(quota.topics ?? quota.Topics);
  const grades = Array.isArray(quota.grades || quota.Grades)
    ? (quota.grades || quota.Grades).map((row) => String(row || '').trim()).filter(Boolean)
    : String(quota.grades || quota.Grades || '')
      .split(/[;,]/)
      .map((row) => row.trim())
      .filter(Boolean);
  const body = {
    audience: quota.audience || undefined,
    kind: quota.kind || undefined,
    grade: quota.grade != null && quota.grade !== '' ? String(quota.grade) : undefined,
    Grade: quota.grade != null && quota.grade !== '' ? String(quota.grade) : undefined,
    grades: grades.length ? grades : undefined,
    Grades: grades.length ? grades : undefined,
    gradeStrict: quota.gradeStrict === true ? true : quota.gradeStrict === false ? false : undefined,
    difficultyLevel: quota.difficultyLevel || quota.DifficultyLevel || undefined,
    difficultyStrict: quota.difficultyStrict === true ? true : quota.difficultyStrict === false ? false : undefined,
    topics: topics.length ? topics : undefined,
    subject: quota.subject || undefined,
    language: quota.language || undefined,
    count: quota.count != null ? Number(quota.count) : undefined,
    mcqCount: quota.mcqCount,
    openCodedCount: quota.openCodedCount,
    writtenCount: quota.writtenCount,
    situationCount: quota.situationCount,
    excludeFigures: quota.excludeFigures === true ? true : undefined,
    asanCount: quota.asanCount != null ? Number(quota.asanCount) : undefined,
    ortaCount: quota.ortaCount != null ? Number(quota.ortaCount) : undefined,
    cetinCount: quota.cetinCount != null ? Number(quota.cetinCount) : undefined,
    excludeQnums: Array.isArray(quota.excludeQnums)
      ? quota.excludeQnums.map((q) => String(q || '').trim()).filter(Boolean).slice(0, 400)
      : undefined,
    includeNeedsReview: quota.includeNeedsReview === true ? true : undefined,
  };
  Object.keys(body).forEach((key) => {
    if (body[key] === undefined || body[key] === null || body[key] === '') delete body[key];
  });
  try {
    const res = await API.post(`/Exams/${examId}/from-bank`, body, FAST);
    const raw = unwrapItem(res.data) || res.data || {};
    return {
      ...raw,
      added: Number(raw.added ?? raw.Added ?? 0) || 0,
      copiedQnums: raw.copiedQnums || raw.CopiedQnums || [],
      warnings: raw.warnings || raw.Warnings || [],
      mcq: Number(raw.mcq ?? raw.Mcq ?? 0) || 0,
      written: Number(raw.written ?? raw.Written ?? 0) || 0,
      situation: Number(raw.situation ?? raw.Situation ?? 0) || 0,
    };
  } catch (err) {
    const status = err?.response?.status;
    const detail = errorMessage(err, '');
    if (status === 400) {
      const soft = new Error(detail || 'Bank sorğusu yanlışdır (400). Mövzu və çətinliyi yoxlayın.');
      soft.code = 'BANK_BAD_REQUEST';
      soft.cause = err;
      throw soft;
    }
    throw err;
  }
}

export async function updateExam(id, payload) {
  if (isPractice()) {
    const vis = payload.visibility || (payload.isPublic === true ? 'public' : payload.isPublic === false ? 'private' : undefined);
    const clamped = vis ? resolvedShareVisibility(payload, vis === 'public') : vis;
    return practiceUpdateExam(id, clamped ? { ...payload, visibility: clamped, isPublic: clamped === 'public' } : payload);
  }
  const requested = payload.visibility || (payload.isPublic === true ? 'public' : payload.isPublic === false ? 'private' : undefined);
  const vis = requested ? resolvedShareVisibility(payload, requested === 'public') : undefined;
  const description = wrapExamDescription(payload.description, payload.pdfFileUrl || payload.pdfFilePath, vis);
  const body = {
    subjectId: payload.subjectId,
    SubjectId: payload.subjectId,
    title: payload.title,
    Title: payload.title,
    durationMinutes: payload.durationMinutes,
    DurationMinutes: payload.durationMinutes,
    totalQuestions: payload.totalQuestions,
    TotalQuestions: payload.totalQuestions,
    startTime: payload.startTime,
    StartTime: payload.startTime,
    endTime: payload.endTime,
    EndTime: payload.endTime,
    status: payload.status,
    Status: payload.status,
    isDraft: payload.isDraft,
    IsDraft: payload.isDraft,
    description,
    Description: description,
    pdfFileUrl: payload.pdfFileUrl,
    PdfFileUrl: payload.pdfFileUrl,
    pdfFilePath: payload.pdfFilePath || payload.pdfFileUrl,
    PdfFilePath: payload.pdfFilePath || payload.pdfFileUrl,
    isPublic: vis === 'public',
    IsPublic: vis === 'public',
    visibility: vis,
    Visibility: vis,
    kind: payload.kind,
    Kind: payload.kind,
    rankingEnabled: payload.rankingEnabled,
    RankingEnabled: payload.rankingEnabled,
  };
  try {
    await API.put(`/Exams/${id}`, body, FAST);
  } catch (err) {
    if (err?.response?.status !== 400) throw err;
    const slim = { ...body };
    delete slim.pdfFileUrl;
    delete slim.PdfFileUrl;
    delete slim.pdfFilePath;
    delete slim.PdfFilePath;
    await API.put(`/Exams/${id}`, slim, FAST);
  }
  const visStored = vis || examVisibility({ ...payload, id, description });
  localDb.setExamVisibility(id, visStored);
  localDb.upsertExam({
    id,
    pdfFileUrl: payload.pdfFileUrl,
    pdfFilePath: payload.pdfFilePath || payload.pdfFileUrl,
    description,
    visibility: visStored,
    isPublic: visStored === 'public',
    status: payload.status,
    isDraft: payload.isDraft,
  });
}

export async function deleteExam(id) {
  if (isPractice()) {
    practiceDeleteExam(id);
    return;
  }
  await API.delete(`/Exams/${id}`, FAST);
  const exams = localDb.getExams().filter((e) => String(e.id) !== String(id));
  localDb.saveExams(exams);
}

export async function fetchExam(id) {
  if (isPractice()) return practiceFetchExam(id);
  let remote = null;
  try {
    const data = await tryGet(`/Exams/${id}`);
    remote = unwrapItem(data);
  } catch {
    remote = null;
  }
  const local = localDb.getExams().find((e) => String(e.id) === String(id)) || null;
  const merged = remote && (remote.title || remote.Title) && local
    ? { ...local, ...remote, title: remote.title || remote.Title || local.title }
    : (withCounts([remote || local].filter(Boolean))[0] || local || remote);
  if (!merged) return merged;
  const remoteOk = Boolean(remote && (remote.id || remote.Id || remote.title || remote.Title || remote.pdfFilePath || remote.PdfFilePath));
  const openToStudents = examVisibility(merged) === 'public'
    || isStudentWeeklyExam(merged)
    || isLiveWeeklyExamId(merged.id ?? merged.Id ?? id);
  if ((currentUserSnapshot().role === 'Student' || !remoteOk) && !openToStudents) {
    const allowed = visibleForCurrentUser([merged]);
    if (!allowed.length) return null;
  }
  return {
    ...merged,
    id: merged.id ?? merged.Id ?? id,
    kind: examKindOf(merged) || merged.kind || merged.Kind,
    teacherId: examOwnerId(merged) ?? (remoteOk ? currentTeacherScope() : examOwnerId(merged)),
    subjectId: merged.subjectId ?? merged.SubjectId,
    status: merged.status || merged.Status,
    pdfFilePath: merged.pdfFilePath || merged.PdfFilePath || local?.pdfFilePath || '',
    pdfFileUrl: merged.pdfFileUrl || merged.PdfFileUrl || local?.pdfFileUrl || '',
    description: merged.description || merged.Description || local?.description || '',
    totalQuestions: merged.totalQuestions ?? merged.TotalQuestions ?? merged.questionCount ?? local?.totalQuestions,
    isAiGenerated: merged.isAiGenerated === true || merged.IsAiGenerated === true,
    visibility: examVisibility(merged),
    isPublic: examVisibility(merged) === 'public',
  };
}

export function paperQuestionsOf(list) {
  return (list || []).filter((q) => !isDriveMarkerQuestion(q));
}

async function fetchQuestionsForId(examId, exam = null) {
  const paths = [`/Questions/exam/${examId}`, `/Exams/${examId}/questions`];
  const found = [];
  for (const path of paths) {
    try {
      const res = await API.get(path, { timeout: 15000 });
      const list = extractQuestionList(res.data).map(normalizeQuestion);
      found.push(...list);
      if (paperQuestionsOf(list).length) break;
    } catch {
      /* try next */
    }
  }
  const embedded = extractQuestionList(exam?.questions || exam?.Questions).map(normalizeQuestion);
  const local = (localDb.getQuestions(examId) || []).map(normalizeQuestion);
  const apiPaper = paperQuestionsOf(found);
  if (apiPaper.length) {
    const merged = dedupeQuestions([...found, ...embedded]);
    localDb.saveQuestions(examId, merged);
    return merged;
  }
  const extraPaper = paperQuestionsOf([...embedded, ...local]);
  if (extraPaper.length) return dedupeQuestions([...embedded, ...local, ...found]);
  return dedupeQuestions(found.length ? found : local);
}

export async function fetchQuestions(examId, exam = null) {
  const ids = questionSourceExamIds(examId, exam);
  if (isPractice()) {
    for (const id of ids) {
      const list = practiceQuestions(id);
      if (paperQuestionsOf(list).length) return list;
    }
    return practiceQuestions(examId);
  }
  let last = [];
  for (const id of ids) {
    const list = await fetchQuestionsForId(id, exam);
    if (paperQuestionsOf(list).length) {
      if (String(id) !== String(examId)) localDb.saveQuestions(examId, list);
      return list;
    }
    if (list.length) last = list;
  }
  return last;
}

function rawQuestionOptions(q) {
  const raw = q?.options ?? q?.Options ?? q?.answers ?? q?.Answers ?? q?.choices ?? q?.Choices ?? [];
  const list = Array.isArray(raw) ? raw : unwrapList(raw);
  return list.map((opt) => ({
    ...opt,
    id: opt.id ?? opt.Id ?? opt.optionId ?? opt.OptionId,
    optionText: opt.optionText || opt.OptionText || opt.text || opt.Text || opt.latex || opt.Latex || '',
    text: opt.text || opt.Text || opt.optionText || opt.OptionText || opt.latex || opt.Latex || '',
    isCorrect: Boolean(opt.isCorrect ?? opt.IsCorrect),
  }));
}

function normalizeQuestion(q) {
  const type = q.type ?? q.Type;
  const typeName = typeof type === 'number'
    ? ['SingleChoice', 'MultipleChoice', 'OpenEnded'][type] || 'SingleChoice'
    : (type || 'SingleChoice');
  const rawText = q.text || q.Text || q.questionText || q.QuestionText || q.title || q.Title
    || q.latex || q.Latex || q.latexSource || q.LatexSource || q.body || q.Body || '';
  const imageUrl = parseQuestionImage({ ...q, text: rawText });
  const marker = isDriveMarkerQuestion({ text: rawText });
  const text = marker
    ? String(rawText || '').trim()
    : stripQuestionImage(rawText)
      .replace(/^__DRIVE__\s*/i, '')
      .replace(/DRVFILE:\S+\s*/gi, '')
      .replace(/VIS:(public|private)\s*/gi, '')
      .trim();
  return {
    ...q,
    id: q.id ?? q.Id ?? q.questionId ?? q.QuestionId,
    qnum: q.qnum || q.Qnum || q.sourceQnum || q.SourceQnum || '',
    text,
    imageUrl,
    type: typeName,
    inputKind: q.inputKind || q.InputKind || (typeName === 'OpenEnded' ? 'Text' : 'Choice'),
    correctText: q.correctText ?? q.CorrectText ?? '',
    correctLetter: q.correctLetter || q.CorrectLetter || '',
    correct_answer: q.correct_answer || q.correctAnswer || q._correct || '',
    difficultyLevel: q.difficultyLevel || q.DifficultyLevel || '',
    points: Number(q.points ?? q.Points ?? pointsForDifficulty(q.difficultyLevel || q.DifficultyLevel)) || 1,
    options: rawQuestionOptions(q),
  };
}

function extractQuestionList(data) {
  if (Array.isArray(data)) return data;
  const list = unwrapList(data);
  if (list.length) return list;
  if (!data || typeof data !== 'object') return [];
  if (data.text || data.Text || data.questionText || data.QuestionText) return [data];
  return [];
}

function dedupeQuestions(list) {
  const seen = new Set();
  const rows = [];
  (list || []).forEach((q) => {
    const key = q?.id != null ? String(q.id) : '';
    if (key && seen.has(key)) return;
    if (key) seen.add(key);
    rows.push(q);
  });
  return rows;
}

export async function addQuestion(examId, payload) {
  if (isPractice()) return practiceAddQuestion(examId, payload);
  const urls = [`/Questions/exam/${examId}`, `/Exams/${examId}/questions`];
  const bodies = [
    payload,
    {
      Text: payload.text,
      Points: payload.points ?? 1,
      Type: payload.type ?? 0,
      InputKind: payload.inputKind,
      CorrectText: payload.correctText,
      DifficultyLevel: payload.difficultyLevel,
      Options: payload.options,
      ImageUrl: payload.imageUrl || payload.ImageUrl || null,
      Image: payload.imageUrl || payload.Image || null,
    },
  ];

  let lastError;
  for (const url of urls) {
    for (const body of bodies) {
      try {
        await API.post(url, body, { timeout: 15000 });
        const list = await fetchQuestions(examId);
        if (list.length) return list[list.length - 1];
      } catch (err) {
        lastError = err;
      }
    }
  }

  throw lastError || new Error('Sual serverə yazılmadı.');
}

export async function ensurePaperQuestions(examId, count) {
  const existing = await fetchQuestions(examId);
  const paper = paperQuestionsOf(existing);
  if (paper.length) return existing;
  const n = Math.min(Math.max(Number(count) || 20, 1), 80);
  const urls = [`/Questions/exam/${examId}`, `/Exams/${examId}/questions`];
  for (let i = 1; i <= n; i += 1) {
    const payload = {
      text: `Sual ${i}`,
      points: 1,
      type: 'SingleChoice',
      inputKind: 'Choice',
      options: [
        { optionText: 'A', isCorrect: false },
        { optionText: 'B', isCorrect: false },
        { optionText: 'C', isCorrect: false },
        { optionText: 'D', isCorrect: false },
        { optionText: 'E', isCorrect: false },
        { optionText: 'Açıq', isCorrect: false },
      ],
    };
    const bodies = [
      payload,
      {
        Text: payload.text,
        Points: 1,
        Type: 0,
        InputKind: 'Choice',
        Options: payload.options,
      },
    ];
    let ok = false;
    for (const url of urls) {
      for (const body of bodies) {
        try {
          await API.post(url, body, { timeout: 15000 });
          ok = true;
          break;
        } catch {
          /* next contract */
        }
      }
      if (ok) break;
    }
  }
  return fetchQuestions(examId);
}

export async function saveDriveFileMarker(examId, fileId) {
  const id = String(fileId || '').trim();
  if (!examId || !id) return;
  const text = `__DRIVE__ DRVFILE:${id}`;
  const list = await fetchQuestions(examId);
  const marker = list.find(isDriveMarkerQuestion);
  if (marker?.id) {
    try {
      await updateQuestion(examId, marker.id, {
        text,
        points: 0,
        type: 'OpenEnded',
        inputKind: 'Text',
        options: [],
        correctText: '',
      });
      return;
    } catch {
      /* add a new marker */
    }
  }
  await addQuestion(examId, {
    text,
    points: 0,
    type: 'OpenEnded',
    inputKind: 'Text',
    options: [],
    correctText: '',
  });
}

export async function updateQuestion(examId, questionId, payload) {
  if (isPractice()) {
    const list = practiceQuestions(examId).map((q) => (
      String(q.id) === String(questionId) ? { ...q, ...payload, id: q.id } : q
    ));
    savePracticeQuestions(examId, list);
    return list.find((q) => String(q.id) === String(questionId));
  }
  const urls = [
    `/Questions/${questionId}`,
    `/Exams/${examId}/questions/${questionId}`,
    `/Questions/exam/${examId}/${questionId}`,
  ];
  const bodies = [
    payload,
    {
      Text: payload.text,
      Points: payload.points ?? 1,
      Type: payload.type ?? 'SingleChoice',
      InputKind: payload.inputKind,
      CorrectText: payload.correctText,
      DifficultyLevel: payload.difficultyLevel,
      Options: payload.options,
      ImageUrl: payload.imageUrl || payload.ImageUrl || null,
      Image: payload.imageUrl || payload.Image || null,
    },
  ];
  let lastError;
  for (const url of urls) {
    for (const method of ['put', 'patch']) {
      for (const body of bodies) {
        try {
          await API[method](url, body, { timeout: 15000 });
          return (await fetchQuestions(examId)).find((q) => String(q.id) === String(questionId));
        } catch (err) {
          lastError = err;
        }
      }
    }
  }
  throw lastError || new Error('Sual yenilənmədi.');
}

export async function extractDrivePdfText(fileId) {
  if (isPractice()) throw new Error('Məşq rejimində Drive AI yoxdur. Real hesabla daxil olun.');
  const id = String(fileId || '').trim();
  if (!id) throw new Error('Drive fayl linki yoxdur.');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 90000);
  const res = await fetch(`/drive-extract?id=${encodeURIComponent(id)}`, { signal: ctrl.signal }).finally(() => {
    clearTimeout(timer);
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || data.error || 'Drive PDF oxunmadı.');
  const text = String(data.text || '').trim();
  if (text.length < 40) {
    throw new Error(data.error || 'Bu PDF skandır. Kart üçün mətnli PDF lazımdır. Faylı dərc edə bilərsiniz.');
  }
  return text;
}

const pdfBytesCache = new Map();

export async function fetchExamPdfBytes(exam) {
  if (isPractice()) return null;
  const examId = exam?.id ?? exam?.Id;
  const cacheKey = examId != null ? `id:${examId}` : `path:${examPdfUrl(exam)}`;
  const cached = pdfBytesCache.get(cacheKey);
  if (cached) return cached;

  const path = examPdfUrl(exam);
  const token = localStorage.getItem('token');
  let notFound = false;

  const asBuffer = async (res) => {
    if (!res) return null;
    if (res.data instanceof ArrayBuffer) return res.data;
    if (res.data instanceof Blob) return res.data.arrayBuffer();
    return res.data;
  };

  if (examId) {
    try {
      const res = await API.get(`/Exams/${examId}/pdf`, {
        responseType: 'arraybuffer',
        timeout: 60000,
        headers: { Accept: 'application/pdf' },
      });
      const buf = await asBuffer(res);
      if (isPdfBuffer(buf)) {
        pdfBytesCache.set(cacheKey, buf);
        return buf;
      }
    } catch (err) {
      if (err?.response?.status === 404) notFound = true;
    }
  }

  const urls = [];
  const apiBase = import.meta.env.VITE_API_URL || (import.meta.env.DEV ? '/api' : '');
  const origin = String(apiBase).replace(/\/api\/?$/, '');
  if (path.startsWith('/uploads') && origin && origin.startsWith('http')) {
    urls.push(`${origin}${path}`);
  } else if (/^https?:\/\//i.test(path)) {
    urls.push(path);
  }

  for (const url of urls) {
    try {
      const res = await fetch(url, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) continue;
      const buf = await res.arrayBuffer();
      if (isPdfBuffer(buf)) {
        pdfBytesCache.set(cacheKey, buf);
        return buf;
      }
    } catch {
      /* next */
    }
  }

  const err = new Error('PDF tapılmadı');
  err.response = { status: notFound ? 404 : 0 };
  throw err;
}

function isPdfBuffer(buf) {
  if (!buf) return false;
  const bytes = new Uint8Array(buf);
  return bytes.length > 4 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;
}

function authHeaders() {
  const token = localStorage.getItem('token');
  if (!token) return {};
  return { Authorization: `Bearer ${token}`, 'X-Access-Token': token };
}

export async function tryGradeAiQuestions(questions, { soft = true } = {}) {
  if (isPractice()) return null;
  const list = Array.isArray(questions) ? questions : [];
  if (!list.length) return null;
  const body = {
    questions: list.map((q) => ({
      text: q.text,
      options: unwrapOptions(q.options).map((o, idx) => ({
        letter: o.letter || ['A', 'B', 'C', 'D', 'E'][idx],
        text: o.text || o.optionText,
        isCorrect: Boolean(o.isCorrect),
      })),
      correctLetter: q.correctLetter || 'A',
      correctText: q.correctText || null,
      difficultyLevel: q.difficultyLevel || 'orta',
    })),
  };
  try {
    const res = await API.post('/Ai/answers', body, {
      timeout: 120000,
      headers: authHeaders(),
    });
    const data = unwrapItem(res.data) || res.data || {};
    const answers = unwrapList(data.answers || data);
    if (!answers.length) return null;
    return answers.map((a) => ({
      index: Number(a.index ?? a.Index) || 0,
      correctLetter: String(a.correctLetter || a.answer || 'A').toUpperCase(),
      correctText: a.correctText || a.openAnswer || '',
      difficultyLevel: a.difficultyLevel || a.difficulty || 'orta',
    }));
  } catch (err) {
    const status = err?.response?.status;
    if (!status || status === 404) return null;
    if (soft && status === 405) return null;
    throw err;
  }
}

export function applyAiAnswers(questions, answers) {
  const list = Array.isArray(questions) ? questions : [];
  const grades = Array.isArray(answers) ? answers : [];
  if (!list.length || !grades.length) return list;
  const letters = ['A', 'B', 'C', 'D', 'E'];
  return list.map((q, i) => {
    const grade = grades.find((a) => Number(a.index) === i + 1) || grades[i];
    const letter = String(grade?.correctLetter || '').toUpperCase();
    if (!['A', 'B', 'C', 'D', 'E', 'OPEN'].includes(letter)) return q;
    return {
      ...q,
      correctLetter: letter,
      correctText: letter === 'OPEN' ? String(grade.correctText || q.correctText || '').trim() : '',
      difficultyLevel: grade.difficultyLevel || q.difficultyLevel || 'orta',
      options: letters.map((L) => {
        const found = unwrapOptions(q.options).find((o) => o.letter === L);
        return { letter: L, text: found?.text || L, isCorrect: L === letter };
      }),
    };
  });
}

export async function tryGenerateAiQuestions(payload, { soft = false } = {}) {
  if (isPractice()) {
    if (soft) return null;
    throw new Error('Məşq rejimində AI yoxdur. Real hesabla daxil olun.');
  }
  const body = {
    title: payload.title,
    topic: payload.topic,
    subjectName: payload.subjectName,
    brief: String(payload.brief || '').slice(0, 24000),
    questionCount: payload.questionCount,
    easy: payload.easy,
    medium: payload.medium,
    hard: payload.hard,
    source: payload.source,
  };
  try {
    const res = await API.post('/Ai/questions', body, { timeout: 90000 });
    const data = unwrapItem(res.data) || res.data || {};
    const list = unwrapList(data.questions || data.Questions || data);
    if (!list.length) return null;
    return list.map((q) => ({
      text: q.text || q.Text || q.questionText || q.QuestionText || q.stem || q.latex || q.Latex,
      options: unwrapOptions(q.options || q.Options).map((o, idx) => ({
        letter: o.letter || o.Letter || ['A', 'B', 'C', 'D', 'E'][idx],
        text: o.text || o.Text || o.optionText || o.OptionText,
        isCorrect: Boolean(o.isCorrect || o.IsCorrect),
      })),
      correctLetter: q.correctLetter || q.CorrectLetter
        || unwrapOptions(q.options || q.Options).find((o) => o.isCorrect || o.IsCorrect)?.letter
        || unwrapOptions(q.options || q.Options).find((o) => o.isCorrect || o.IsCorrect)?.Letter
        || 'A',
      difficultyLevel: q.difficultyLevel || q.difficulty || 'orta',
    }));
  } catch (err) {
    const status = err?.response?.status;
    if (!status || status === 404 || (soft && [401, 403, 405, 502, 503].includes(status))) return null;
    throw err;
  }
}

export async function uploadExamPdfPack(examId, file, questionCount) {
  const form = new FormData();
  form.append('file', file, file.name || 'exam.pdf');
  form.append('questionCount', String(questionCount));
  const paths = [`/Exams/${examId}/pdf-pack`, `/Exams/${examId}/upload-pdf`];
  let lastError;
  for (const path of paths) {
    try {
      const res = await API.post(path, form, {
        timeout: 120000,
      });
      return unwrapItem(res.data) || res.data;
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error('PDF yüklənmədi.');
}

export async function saveAnswerKey(examId, answers) {
  if (isPractice()) {
    const list = practiceQuestions(examId);
    savePracticeQuestions(examId, list);
    return list;
  }
  const res = await API.put(`/Questions/exam/${examId}/answer-key`, { answers }, { timeout: 15000 });
  const list = Array.isArray(res.data) ? res.data : unwrapList(res.data);
  return list.map(normalizeQuestion);
}

export async function fetchQuestionDifficulty(examId) {
  if (isPractice()) return [];
  try {
    const res = await API.get(`/Questions/exam/${examId}/difficulty`, { timeout: 8000 });
    return unwrapList(res.data);
  } catch {
    return [];
  }
}

export async function fetchExamSubmissions(examId) {
  if (isPractice()) {
    const mine = practiceSubmissions().filter((s) => String(s.examId) === String(examId));
    const peers = practiceExamPeers(examId);
    const seen = new Set(mine.map((s) => String(s.studentId)));
    return [...mine, ...peers.filter((p) => !seen.has(String(p.studentId)))];
  }
  try {
    const data = await API.get(`/Submissions/exam/${examId}`, { timeout: 8000 }).then((r) => r.data);
    const list = unwrapList(data);
    if (list.length || Array.isArray(data)) return list;
  } catch {
    /* local */
  }
  return localDb.getSubmissions().filter((s) => String(s.examId) === String(examId));
}

export async function fetchWeeklyRankingSource() {
  if (isPractice()) return practiceWeeklyRankingSource();
  const exams = (await fetchExams()).filter((exam) => {
    if (resolveExamStatus(exam) === 'Draft') return false;
    return examRankingEnabled(exam);
  });
  let students = [];
  try {
    students = (await fetchStudents()).filter(Boolean);
  } catch {
    students = [];
  }
  const lists = [];
  const chunk = 6;
  for (let i = 0; i < exams.length; i += chunk) {
    const part = exams.slice(i, i + chunk);
    lists.push(
      ...(await Promise.all(part.map((exam) => fetchExamSubmissions(exam.id).catch(() => [])))),
    );
  }
  const submissions = lists.flat().map(normalizeSubmission).filter(Boolean);
  return { exams, students, submissions };
}

function enrichReview(data, examId) {
  const row = data?.result || data || {};
  const local = !isPractice() && examId
    ? localDb.getSubmissions().find((s) => String(s.examId ?? s.ExamId) === String(examId))
    : null;
  const answers = data?.answers || row.answers || local?.answers || [];
  const paper = (data?.questions || []).length
    ? data.questions
    : (local?.questions?.length
      ? local.questions
      : (examId ? (isPractice() ? practiceQuestions(examId) : localDb.getQuestions(examId)) : []));
  const hasKeys = questionsHaveAnswerKeys(data?.questions || row.questions || []);
  if (answers.length && paper.length) {
    const graded = gradeExam(paper.map((q) => ({
      ...q,
      options: q.options || q.Options,
    })), answers);
    const apiCorrect = Number(row.correctAnswersCount ?? row.percent ?? 0);
    if (!hasKeys || (apiCorrect === 0 && graded.correct > 0)) {
      return {
        ...data,
        answers,
        questions: graded.questions,
        result: {
          ...row,
          percent: graded.percent,
          score: graded.percent,
          correctAnswersCount: graded.correct,
          totalQuestions: graded.total,
        },
        examEnded: true,
      };
    }
  }
  if (hasKeys && data?.questions?.length) return data;
  if (local?.questions?.length) {
    return {
      ...data,
      answers: answers.length ? answers : local.answers,
      questions: local.questions,
      result: { ...row, ...local, ...(data?.result || {}) },
    };
  }
  if (data?.questions?.length) return data;
  if (row.questions?.length) return { ...data, questions: row.questions };
  return data;
}

export async function fetchExamReview(studentExamId) {
  if (isPractice()) {
    const found = practiceFindReview(studentExamId);
    return enrichReview(found, found?.examId || found?.result?.examId);
  }
  const res = await API.get(`/Submissions/review/${studentExamId}`, { timeout: 8000 });
  const data = unwrapItem(res.data) || res.data;
  return enrichReview(data, data?.result?.examId || data?.examId);
}

export async function fetchExamReviewByExam(examId) {
  if (isPractice()) return enrichReview(practiceFindReview(examId), examId);
  const res = await API.get(`/Submissions/exam/${examId}/review`, { timeout: 8000 });
  const data = unwrapItem(res.data) || res.data;
  return enrichReview(data, examId);
}

export async function fetchUsersByRole(role = 'Student') {
  if (isPractice()) return [];
  const pageSize = 200;
  const all = [];
  let pageNumber = 1;
  for (let i = 0; i < 50; i += 1) {
    const res = await API.get('/Users', {
      params: { role, includeDeleted: false, pageNumber, pageSize },
      timeout: 8000,
    });
    const rows = unwrapList(res.data);
    all.push(...rows);
    const meta = unwrapPageMeta(res.data, rows.length);
    if (!meta.hasNext || rows.length === 0) break;
    pageNumber += 1;
  }
  return all;
}

function countUsers(data) {
  return unwrapList(data).filter((user) => !(user?.isDeleted || user?.IsDeleted)).length;
}

export async function fetchCommunityCounts() {
  const root = String(import.meta.env.VITE_API_URL || 'https://api.exampulse.az/api').replace(/\/$/, '');
  const load = (role) => axios.get(`${root}/Users`, {
    params: { role, includeDeleted: false },
    timeout: 8000,
  });
  const [teachers, students] = await Promise.all([load('Teacher'), load('Student')]);
  return {
    teachers: countUsers(teachers.data),
    students: countUsers(students.data),
  };
}

export async function fetchTeacherDirectory() {
  if (isPractice()) {
    return mergeTeacherDirectory([
      [
        {
          id: 'demo',
          fullName: 'ExamPulse',
          position: 'Bakı',
          subjects: ['Riyaziyyat', 'Azərbaycan dili'],
          bio: 'ExamPulse riyaziyyat və Azərbaycan dili üzrə açıq sınaqlar təqdim edir. Hər kəs daxil olub imtahan verə bilər.',
        },
        {
          id: 'demo-paid',
          fullName: 'Nigar Həsənova',
          position: 'Gəncə',
          subjects: ['Riyaziyyat'],
          bio: 'Gəncədə riyaziyyat müəllimi. Özəl hazırlıq sınaqları yalnız öz şagirdləri üçündür.',
        },
        {
          id: PRACTICE_TEACHER_ID,
          fullName: 'ExamPulse (məşq)',
          position: 'Bakı',
          subjects: ['Fizika'],
          bio: 'Məşq kabineti. Açıq Azərbaycan dili sınağı hamıya açıqdır.',
        },
      ],
      practiceAdminTeachers(),
    ]);
  }
  const fromLocal = localDb.getPublicTeachers();
  let remote = [];
  try {
    remote = (await fetchUsersByRole('Teacher')).map(mapStudent).filter(Boolean);
  } catch {
    remote = [];
  }
  return mergeTeacherDirectory([fromLocal, remote]);
}

export async function fetchStudentHistoryById(studentId) {
  if (!studentId) return [];
  const res = await API.get(`/Submissions/history/${studentId}`, { timeout: 8000 });
  return unwrapList(res.data).map(normalizeSubmission);
}

export async function fetchStudentHistory(studentId) {
  if (isPractice()) {
    return practiceSubmissions().filter((s) => !studentId || String(s.studentId) === String(studentId));
  }
  const remote = [];
  try {
    const res = await API.get('/Submissions/history/me', { timeout: 8000 });
    remote.push(...unwrapList(res.data).map(normalizeSubmission));
  } catch {
    if (studentId) {
      try {
        const res = await API.get(`/Submissions/history/${studentId}`, { timeout: 8000 });
        remote.push(...unwrapList(res.data).map(normalizeSubmission));
      } catch {
        /* local */
      }
    }
  }

  const local = localDb.getSubmissions()
    .filter((s) => !studentId || String(s.studentId) === String(studentId))
    .map(normalizeSubmission);

  const map = new Map();
  [...remote, ...local].forEach((item) => {
    const key = String(item.studentExamId || item.id || item.examId);
    if (!map.has(key)) map.set(key, item);
  });
  return Array.from(map.values());
}

export async function saveExamProgress(payload) {
  if (isPractice()) return;
  if (!payload?.studentExamId) return;
  await API.post('/Submissions/progress', {
    studentExamId: Number(payload.studentExamId) || 0,
    examId: payload.examId,
    studentId: payload.studentId,
    answers: payload.answers || [],
  }, { timeout: 8000 });
}

export async function startExam({ examId, studentId }) {
  if (isPractice()) return practiceStartExam(examId);
  const res = await API.post('/Submissions', { examId, studentId }, { timeout: 25000 });
  return unwrapItem(res.data) || res.data;
}

async function paperForGrade(examId) {
  if (isPractice()) return practiceQuestions(examId) || [];
  const local = localDb.getQuestions(examId) || [];
  if (local.length) return local;
  try {
    return await fetchQuestions(examId);
  } catch {
    return [];
  }
}

function localGrade(payload, extraQuestions = []) {
  const paper = extraQuestions.length
    ? extraQuestions
    : (isPractice() ? practiceQuestions(payload.examId) : localDb.getQuestions(payload.examId));
  return gradeExam(paper || [], payload.answers || []);
}

function withLocalScore(row, payload, extraQuestions = []) {
  const graded = localGrade(payload, extraQuestions);
  const apiCorrect = Number(row?.correctAnswersCount ?? row?.percent ?? row?.score ?? 0);
  const useLocal = graded.total > 0 && ((apiCorrect === 0 && graded.correct > 0) || !row?.questions?.length);
  if (!useLocal && row?.questions?.length) return { ...row, answers: payload.answers || row.answers };
  return {
    ...row,
    score: graded.percent,
    percent: graded.percent,
    correctAnswersCount: graded.correct,
    totalQuestions: graded.total,
    answers: payload.answers || row.answers,
    questions: graded.questions,
  };
}

export async function submitExam(payload) {
  const paper = await paperForGrade(payload.examId);
  const graded = gradeExam(paper || [], payload.answers || []);
  if (isPractice()) return practiceSubmitExam(payload, graded);
  try {
    const res = await API.post('/Submissions/submit', {
      studentExamId: payload.studentExamId || 0,
      examId: payload.examId,
      studentId: payload.studentId,
      answers: payload.answers || [],
    }, { timeout: 15000 });
    const created = unwrapItem(res.data) || res.data;
    const normalized = normalizeSubmission({
      ...created,
      examId: created.examId || payload.examId,
      studentId: created.studentId || payload.studentId,
      studentName: created.studentName || payload.studentName,
    });
    const scored = withLocalScore(normalized, payload, paper);
    localDb.addSubmission(scored);
    return scored;
  } catch {
    const fallback = gradeExam(paper || [], payload.answers || []);
    const exam = localDb.getExams().find((e) => String(e.id) === String(payload.examId));
    const submission = {
      id: payload.studentExamId || uid('sub'),
      studentExamId: payload.studentExamId,
      examId: payload.examId,
      examTitle: exam?.title,
      studentId: payload.studentId,
      studentName: payload.studentName,
      score: fallback.percent,
      percent: fallback.percent,
      correctAnswersCount: fallback.correct,
      totalQuestions: fallback.total,
      submittedAt: new Date().toISOString(),
      answers: payload.answers,
      questions: fallback.questions,
    };
    localDb.addSubmission(submission);
    return submission;
  }
}

export async function fetchDuelLookup(code) {
  const res = await API.get('/Duels/lookup', { params: { code }, timeout: 8000 });
  const item = unwrapItem(res.data) || res.data || {};
  const id = item.id ?? item.Id;
  if (id == null) return null;
  return {
    id,
    fullName: item.fullName || item.FullName || 'Şagird',
    duelCode: item.duelCode || item.DuelCode || code,
  };
}

export async function fetchMyDuels() {
  const res = await API.get('/Duels', { timeout: 8000 });
  return unwrapList(res.data);
}

export async function postDuel(payload) {
  const res = await API.post('/Duels', payload, FAST);
  return unwrapItem(res.data) || res.data;
}

export async function patchDuel(id, status) {
  const res = await API.patch(`/Duels/${id}`, { status }, FAST);
  return unwrapItem(res.data) || res.data;
}

function normalizeSubmission(item) {
  if (!item || typeof item !== 'object') return item;
  const id = item.id ?? item.studentExamId;
  const total = item.totalQuestions || 1;
  const correct = item.correctAnswersCount ?? 0;
  const percentValue = item.percent ?? item.score ?? percent(correct, total);
  const durationSeconds = item.durationSeconds
    ?? (item.startedAt && item.submittedAt
      ? Math.max(0, Math.round((new Date(item.submittedAt) - new Date(item.startedAt)) / 1000))
      : 0);
  return {
    ...item,
    id,
    studentExamId: item.studentExamId ?? item.id,
    score: percentValue,
    percent: Number(percentValue) || 0,
    durationSeconds,
  };
}
