import { useContext, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import Header from '../components/home/Header';
import Hero from '../components/home/Hero';
import RepublicBanner from '../components/home/RepublicBanner';
import CtaBand from '../components/home/CtaBand';
import Footer from '../components/home/Footer';
import '../components/home/home.css';
import { scrollToHash } from '../lib/scrollToHash';

export default function Home() {
  const { enterPractice, user } = useContext(AuthContext);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const id = String(location.hash || '').replace('#', '');
    if (!id) return;
    scrollToHash(id);
  }, [location.hash, location.pathname]);

  const practiceStudent = () => {
    enterPractice('Student');
    navigate('/student');
  };

  const practiceTeacher = () => {
    enterPractice('Teacher');
    navigate('/teacher');
  };

  const practiceStarted = useRef(false);
  useEffect(() => {
    const role = new URLSearchParams(location.search).get('practice');
    if (role !== 'Admin' && role !== 'Teacher' && role !== 'Student') return;
    if (practiceStarted.current) return;
    practiceStarted.current = true;
    const dest = role === 'Admin' ? '/admin' : role === 'Teacher' ? '/teacher' : '/student';
    queueMicrotask(() => {
      enterPractice(role);
      navigate(dest, { replace: true });
    });
  }, [location.search, enterPractice, navigate]);

  const real = user && !user.practice;
  const continueTo = user?.role === 'Teacher'
    ? '/teacher'
    : user?.role === 'Student'
      ? '/student'
      : user?.role === 'Admin'
        ? '/admin'
        : null;

  return (
    <div className="home-page">
      <Header overlay />
      {real && continueTo ? (
        <div className="mx-auto max-w-[1120px] px-5 pt-6">
          <button
            type="button"
            className="text-sm font-semibold text-[var(--hp-accent)]"
            onClick={() => navigate(continueTo)}
          >
            Davam et: {user.fullName || user.email}
          </button>
        </div>
      ) : null}
      <main>
        <Hero onPractice={practiceStudent} onTeacherPractice={practiceTeacher} />
        <RepublicBanner />
        <CtaBand />
      </main>
      <Footer />
    </div>
  );
}
