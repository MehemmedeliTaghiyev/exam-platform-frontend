import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import Header from '../components/home/Header';
import Hero from '../components/home/Hero';
import ProgramGrid from '../components/home/ProgramGrid';
import Distinctive from '../components/home/Distinctive';
import Footer from '../components/home/Footer';
import '../components/home/home.css';
import '../components/home/homeLanding.css';
import { scrollToHash } from '../lib/scrollToHash';

export default function Home() {
  const location = useLocation();

  useEffect(() => {
    const id = String(location.hash || '').replace('#', '');
    if (!id) return;
    scrollToHash(id);
  }, [location.hash, location.pathname]);

  return (
    <div className="home-page home-landing">
      <Header overlay />
      <main>
        <Hero />
        <ProgramGrid />
        <Distinctive />
      </main>
      <Footer />
    </div>
  );
}
