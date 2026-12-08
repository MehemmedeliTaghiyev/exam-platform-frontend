import { useState } from 'react';

const SLIDES = [
  { src: '/home-campus.jpg', position: 'center center', alt: 'Ağaclı həyətdən məktəb binasına gedən yol' },
  { src: '/home-campus.jpg', position: 'center 30%', alt: 'Qırmızı kərpic məktəb binası və payız ağacları' },
];

export default function Hero() {
  const [index, setIndex] = useState(0);
  const slide = SLIDES[index];
  const step = (dir) => setIndex((current) => (current + dir + SLIDES.length) % SLIDES.length);

  return (
    <section className="ep-hero" aria-label="ExamPulse">
      <div className="ep-hero-copy">
        <h1>Təhsil millətimizin gələcəyidir.</h1>
      </div>
      <div className="ep-hero-photo">
        <img src={slide.src} alt={slide.alt} style={{ objectPosition: slide.position }} />
        <div className="ep-hero-arrows">
          <button type="button" aria-label="Əvvəlki şəkil" onClick={() => step(-1)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5 8 12l7 7" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>
          </button>
          <button type="button" aria-label="Növbəti şəkil" onClick={() => step(1)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 7 7-7 7" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>
          </button>
        </div>
      </div>
    </section>
  );
}
