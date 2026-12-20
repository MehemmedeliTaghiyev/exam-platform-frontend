import { createContext, useState, useEffect } from 'react';
import { flushSync } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import API from '../api/axios';
import { isAiEnabled, normalizeRole, TRIAL_ENDED_MESSAGE } from '../lib/utils';
import { teacherDriveFolderUrl } from '../lib/driveLinks';
import { localDb } from '../lib/localDb';
import { teacherSubjectOf } from '../lib/storageCatalog';
import { clearPractice, ensurePracticeTeacherData, practiceUser, setPracticeRole } from '../lib/practice';
import { claimDeviceSession, watchDeviceSession } from '../lib/deviceSession';
import { teacherTokenAccount } from '../lib/tokens';
import { ensurePrimarySubscription } from '../lib/groupSubscriptions';
import { Button } from '../components/ui';

export const AuthContext = createContext();

function normalizeUser(raw) {
  if (!raw) return null;
  const user = raw.user || raw;
  const id = user.id || user.userId;
  const rawAi = user.aiEnabled ?? user.AiEnabled;
    const aiEnabled = isAiEnabled({ ...user, aiEnabled: rawAi }) || Boolean(id && localDb.getTeacherAi(id));
  return {
    ...user,
    id,
    fullName: user.fullName || user.name,
    role: normalizeRole(user.role || user.roles?.[0]),
    email: user.email,
    userName: user.userName || user.username,
    teacherId: user.teacherId ?? user.TeacherId ?? (normalizeRole(user.role || user.roles?.[0]) === 'Teacher' ? id : null),
    groupName: user.groupName || user.GroupName || '',
    groupId: user.groupId ?? user.GroupId ?? null,
    trialMessage: user.trialMessage || user.TrialMessage || '',
    aiEnabled,
    billingPlan: user.billingPlan || user.BillingPlan || '',
    trialEndsAt: user.trialEndsAt || user.TrialEndsAt || null,
    trialStartsAt: user.trialStartsAt || user.TrialStartsAt || null,
    trialDays: user.trialDays ?? user.TrialDays ?? null,
    position: user.position || user.Position || '',
    phone: user.phone || user.Phone || '',
    firstName: user.firstName || user.FirstName || '',
    lastName: user.lastName || user.LastName || '',
    driveFolderUrl: user.driveFolderUrl || user.DriveFolderUrl || teacherDriveFolderUrl(user),
    teachingSubject: teacherSubjectOf(user) || localDb.getTeacherSubject(id, user.email),
    grade: user.grade || user.Grade || user.classYear || user.ClassYear || localDb.getStudentGrade(id) || '',
  };
}

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [accessClosed, setAccessClosed] = useState(false);
  const [accessNote, setAccessNote] = useState('');
  const navigate = useNavigate();

  const logout = () => {
    sessionStorage.removeItem('exampulse_live_session');
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    localStorage.removeItem('userId');
    clearPractice();
    setUser(null);
  };

  const enterPractice = (role) => {
    localStorage.removeItem('token');
    const demo = practiceUser(role);
    setPracticeRole(role);
    if (role === 'Teacher' || role === 'Admin') ensurePracticeTeacherData();
    localStorage.setItem('user', JSON.stringify(demo));
    localStorage.setItem('userId', String(demo.id));
    setAccessClosed(false);
    flushSync(() => setUser(demo));
    return demo;
  };

  useEffect(() => {
    try {
      const token = localStorage.getItem('token');
      const storedUser = localStorage.getItem('user');
      if (storedUser && storedUser !== 'undefined') {
        const parsed = JSON.parse(storedUser);
        if (parsed?.practice) {
          clearPractice();
          localStorage.removeItem('user');
          localStorage.removeItem('userId');
        } else if (token) {
          setUser(normalizeUser(parsed));
        }
      }
    } catch {
      localStorage.removeItem('user');
      localStorage.removeItem('token');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const onExpired = () => {
      const here = `${window.location.pathname}${window.location.search}`;
      sessionStorage.setItem('login_notice', 'Sessiya bitib. Yenidən daxil olun.');
      logout();
      if (window.location.pathname.startsWith('/login')) return;
      const next = here.startsWith('/') && !here.startsWith('//') ? `?next=${encodeURIComponent(here)}` : '';
      navigate(`/login${next}`, { replace: true, state: { notice: 'Sessiya bitib. Yenidən daxil olun.' } });
    };
    window.addEventListener('session-expired', onExpired);
    return () => window.removeEventListener('session-expired', onExpired);
  }, [navigate]);

  useEffect(() => {
    const onClosed = (event) => {
      let stored = null;
      try {
        stored = JSON.parse(localStorage.getItem('user') || 'null');
      } catch {
        stored = null;
      }
      const apiMsg = String(event?.detail?.message || '');
      const teacher = normalizeRole(stored?.role) === 'Teacher';
      logout();
      if (teacher && /admin təsdiq/i.test(apiMsg)) setAccessNote('Qeydiyyatdan sonra kabinet dərhal açılır. E-poçt və şifrəni yoxlayıb yenidən daxil olun.');
      else setAccessNote(apiMsg || 'Giriş hazırda bağlıdır.');
      setAccessClosed(true);
    };
    window.addEventListener('access-closed', onClosed);
    return () => window.removeEventListener('access-closed', onClosed);
  }, []);

  useEffect(() => watchDeviceSession(() => {
    setAccessNote('Bu hesab başqa pəncərədə açıldı. Eyni anda yalnız bir giriş qalır.');
    setAccessClosed(true);
    logout();
  }), []);

  useEffect(() => {
    if (!user?.id || user.practice) return;
    claimDeviceSession(user.id);
  }, [user?.id, user?.practice]);

  const completeLogin = (data, extras = {}) => {
    const token = data?.token || data?.accessToken || data?.Token;
    if (!token) {
      const err = new Error('NO_TOKEN');
      err.code = 'NO_TOKEN';
      throw err;
    }
    const normalized = normalizeUser({ ...data, ...extras });
    if (normalized?.id && normalized.teachingSubject) {
      localDb.setTeacherSubject(normalized.id, normalized.teachingSubject, normalized.email);
    } else if (normalized?.id) {
      const savedSubject = localDb.getTeacherSubject(normalized.id, normalized.email);
      if (savedSubject) normalized.teachingSubject = savedSubject;
    }
    localStorage.setItem('token', token);
    localStorage.setItem('user', JSON.stringify(normalized));
    if (normalized?.id) localStorage.setItem('userId', String(normalized.id));
    if (normalized?.role === 'Teacher' || normalized?.role === 'Admin') {
      teacherTokenAccount(normalized);
    }
    if (normalized?.role === 'Student') {
      ensurePrimarySubscription(normalized);
    }
    setAccessClosed(false);
    setUser(normalized);
    return normalized;
  };

  const login = async (credentials) => {
    clearPractice();
    const payload = {
      ...credentials,
      email: (() => {
        const raw = String(credentials?.email || '').trim();
        return raw.includes('@') ? raw.toLowerCase() : raw;
      })(),
      password: credentials?.password ?? '',
    };
    let lastError;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const response = await API.post('/Auth/login', payload, { timeout: 25000 });
        return completeLogin(response.data);
      } catch (err) {
        lastError = err;
        const status = err?.response?.status;
        const retryable = !status || status === 502 || status === 503 || status === 504 || err?.code === 'ECONNABORTED' || err?.code === 'ERR_NETWORK';
        if (!retryable || attempt === 2) throw err;
        await new Promise((resolve) => setTimeout(resolve, 800 * (attempt + 1)));
      }
    }
    throw lastError;
  };

  const register = async (userData) => {
    clearPractice();
    const response = await API.post('/Auth/register', userData);
    const data = response.data || {};
    const extras = {
      teachingSubject: userData.teachingSubject || userData.TeachingSubject,
      position: userData.position || userData.Position,
      phone: userData.phone || userData.Phone,
      firstName: userData.firstName || userData.FirstName,
      lastName: userData.lastName || userData.LastName,
      driveFolderUrl: userData.driveFolderUrl || userData.DriveFolderUrl,
      trialStartsAt: userData.trialStartsAt || userData.TrialStartsAt,
      trialEndsAt: userData.trialEndsAt || userData.TrialEndsAt,
      billingPlan: userData.billingPlan || userData.BillingPlan || 'FreeTrial',
      role: data.role || data.Role || userData.role || 'Teacher',
    };
    if (data.token || data.accessToken || data.Token) {
      return completeLogin(data, extras);
    }
    return login({ email: userData.email, password: userData.password });
  };

  const patchUser = (partial) => {
    setUser((prev) => {
      if (!prev) return prev;
      const next = { ...prev, ...partial };
      localStorage.setItem('user', JSON.stringify(next));
      return next;
    });
  };

  return (
    <AuthContext.Provider value={{ user, login, register, completeLogin, logout, enterPractice, patchUser, loading, accessClosed, setAccessClosed }}>
      {accessClosed && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-slate-950/90 px-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow-xl dark:bg-slate-900">
            <h1 className="text-2xl font-bold text-ink dark:text-white">
              {accessNote === TRIAL_ENDED_MESSAGE ? 'Sınaq müddəti bitib' : 'Giriş bağlıdır'}
            </h1>
            <p className="mt-3 text-sm leading-6 text-gray-700 dark:text-gray-200">
              {accessNote || 'Giriş hazırda bağlıdır.'}
            </p>
            <Button
              className="mt-6 w-full"
              onClick={() => {
                setAccessClosed(false);
                navigate('/login');
              }}
            >
              Giriş səhifəsinə qayıt
            </Button>
          </div>
        </div>
      )}
      {children}
    </AuthContext.Provider>
  );
};
