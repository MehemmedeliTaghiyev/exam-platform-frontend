import { useContext, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AuthContext } from '../context/AuthContext';
import Header from '../components/home/Header';
import Hero from '../components/home/Hero';
import ProgramGrid from '../components/home/ProgramGrid';
import Distinctive from '../components/home/Distinctive';
import Footer from '../components/home/Footer';
import '../components/home/home.css';
import '../components/home/homeLanding.css';
import { scrollToHash } from '../lib/scrollToHash';

export default function Home() {
  const { user } = useContext(AuthContext);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const id = String(location.hash || '').replace('#', '');
    if (!id) return;
    scrollToHash(id);
  }, [location.hash, location.pathname]);

  const real = user && !user.practice;
  const continueTo = user?.role === 'Teacher' ? '/teacher' : user?.role === 'Student' ? '/student' : null;

  return (
    <div className="home-page home-landing">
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
        <Hero />
        <ProgramGrid />
        <Distinctive />
      </main>
      <Footer />
    </div>
  );
}
