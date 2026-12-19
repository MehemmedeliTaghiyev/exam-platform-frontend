import { useContext, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MapPin } from 'lucide-react';
import { AuthContext } from '../context/AuthContext';
import { fetchExams } from '../lib/examApi';
import { localDb } from '../lib/localDb';
import { teacherSubjectOf } from '../lib/storageCatalog';
import { examRowTitle } from './ExamRow';
import { examAudience, isMixedSyllabusExam, teacherSyllabusState } from '../lib/syllabus';

export default function TeacherSyllabusPanel() {
  const { user } = useContext(AuthContext);
  const navigate = useNavigate();
  const subject = teacherSubjectOf(user) || localDb.getTeacherSubject(user?.id, user?.email);
  const [exams, setExams] = useState([]);
  const topicKey = `exampulse-cabinet-topic:${user?.id || 'me'}:${subject || ''}`;
  const [picked, setPicked] = useState('');

  useEffect(() => {
    fetchExams().then(setExams).catch(() => setExams([]));
  }, [user?.id]);

  useEffect(() => {
    setPicked(window.localStorage.getItem(topicKey) || '');
  }, [topicKey]);

  const mine = useMemo(
    () => exams.filter((exam) => String(exam.teacherId ?? exam.TeacherId ?? user?.id) === String(user?.id)),
    [exams, user?.id],
  );
  const state = useMemo(() => teacherSyllabusState(mine, subject), [mine, subject]);
  const current = state.topics.find((topic) => String(topic.id) === String(picked)) || state.current;

  const chooseTopic = (topic) => {
    setPicked(String(topic.id));
    window.localStorage.setItem(topicKey, String(topic.id));
  };

  if (!subject) {
    return (
      <section className="cb-block">
        <h2>Sillabus</h2>
        <p className="cb-sub">Fənn qeydiyyatda seçiləndən sonra sillabus burada açılır.</p>
      </section>
    );
  }

  return (
    <section className="cb-block">
      <div className="cb-head">
        <h2>Sillabus · {subject}</h2>
        <span className="cb-count">{state.done} / {state.total}</span>
      </div>
      <p className="cb-sub">{state.done}/{state.total} mövzuda sınaq paylaşılıb</p>
      {current ? (
        <p className="cb-now">
          <MapPin size={20} />
          Hazırda: <strong>{current.title}</strong>
        </p>
      ) : (
        <p className="cb-sub">Hələ mövzu paylaşılmayıb.</p>
      )}
      <ul className="cb-topics">
        {state.topics.map((topic) => {
          const here = current?.id === topic.id;
          const shared = topic.exams.length > 0;
          return (
            <li key={topic.id} className={here ? 'here' : ''}>
              <button
                type="button"
                className="cb-topic"
                aria-current={here ? 'true' : undefined}
                onClick={() => chooseTopic(topic)}
              >
                <span>{topic.order}</span>
                <p>{topic.title}</p>
                <em className={shared ? 'ok' : ''}>{shared ? 'Paylaşılıb' : 'Boş'}</em>
              </button>
              {shared ? (
                <ul className="cb-exams">
                  {topic.exams.map((exam) => (
                    <li key={exam.id}>
                      <button type="button" onClick={() => navigate(`/teacher/exams/${exam.id}`)}>
                        {examRowTitle(exam)}
                      </button>
                      <small>
                        {isMixedSyllabusExam(exam) || examAudience(exam) === 'students' ? 'öz tələbələr' : 'hamı'}
                      </small>
                    </li>
                  ))}
                </ul>
              ) : null}
            </li>
          );
        })}
      </ul>
      {!state.topics.length ? <p className="cb-sub">Sillabus mövzusu yoxdur.</p> : null}
    </section>
  );
}
