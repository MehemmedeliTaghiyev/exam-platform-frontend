import { Link } from 'react-router-dom';

const CARDS = [
  {
    href: '/register/student',
    title: 'Şagird',
    text: 'Hər gün keçdiyin son mövzu üzrə sınaq və əvvəlki mövzulardan təkrar.',
  },
  {
    href: '/register/teacher',
    title: 'Müəllim',
    text: 'Sınaq yarat, şagirdlərinin nəticəsini izlə və zəif mövzunu gör.',
  },
  {
    href: '/register/student',
    title: 'Həftəlik sınaq',
    text: 'Hər həftə yeni sınaq. Abituriyent üçün ödənişsizdir.',
  },
  {
    href: '/teachers',
    title: 'Fənnlər',
    text: 'Riyaziyyatdan başlayaraq fənnini seç və hazırlığa davam et.',
  },
];

export default function ProgramGrid() {
  return (
    <section className="ep-programs" id="imkanlar" aria-label="İmkanlar">
      <div className="ep-programs-grid">
        {CARDS.map((card) => (
          <Link key={card.title} to={card.href} className="ep-card">
            <h2>{card.title}</h2>
            <p>{card.text}</p>
            <span className="ep-card-arrow" aria-hidden="true">→</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
