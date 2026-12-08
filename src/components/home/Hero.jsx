import {
  ArrowRight,
  BookOpen,
  Calculator,
  FlaskConical,
  Languages,
} from 'lucide-react';

const SUBJECTS = ['Riyaziyyat', 'Azərbaycan dili', 'İngilis dili', 'Kimya', 'Fizika'];

export default function Hero({ onPractice, onTeacherPractice }) {
  return (
    <section className="hp-hero" aria-label="İmtahana hazırlıq">
      <div className="hp-hero-inner">
        <div className="hp-hero-copy">
          <p className="hp-hero-badge">Abituriyent və müəllimlər üçün</p>
          <h1 className="hp-h1">
            İmtahana<br />hazırlığı <em>ölç, anla,<br />irəlilə.</em>
          </h1>
          <p className="hp-hero-lead">
            ExamPulse test nəticələrini anlamağa, zəif mövzularını kəşf etməyə və hədəfinə addım-addım çatmağa kömək edir.
          </p>
          <div className="hp-hero-actions">
            <button type="button" onClick={onPractice} className="hp-btn hp-btn-gold hp-lift">
              Şagird kimi test et
              <ArrowRight size={16} aria-hidden="true" />
            </button>
            {onTeacherPractice ? (
              <button type="button" onClick={onTeacherPractice} className="hp-btn hp-btn-ghost hp-lift">
                Müəllim kimi sınaq iştirakı et
              </button>
            ) : null}
            <button
              type="button"
              disabled
              title="Tezliklə"
              className="hp-btn hp-btn-ghost hp-lift opacity-55 cursor-not-allowed"
            >
              Magistratura · tezliklə
            </button>
          </div>
          <div className="hp-chips" aria-label="Fənlər">
            {SUBJECTS.map((name) => (
              <span key={name} className="hp-chip">
                {name === 'Riyaziyyat' ? <Calculator size={13} aria-hidden="true" /> : null}
                {name === 'Azərbaycan dili' ? <BookOpen size={13} aria-hidden="true" /> : null}
                {name === 'İngilis dili' ? <Languages size={13} aria-hidden="true" /> : null}
                {name === 'Kimya' ? <FlaskConical size={13} aria-hidden="true" /> : null}
                {name}
              </span>
            ))}
            <span className="hp-chip hp-chip-more">+ digər fənlər</span>
            <span className="hp-chip opacity-50" title="Tezliklə">Magistratura · tezliklə</span>
          </div>
        </div>
      </div>
    </section>
  );
}
