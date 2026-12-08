import { Link } from 'react-router-dom';

const LEFT = [
  {
    title: 'Gündəlik sınaq',
    text: 'Hər yeni gün keçdiyin son mövzu üzrə sınaq açılır.',
  },
  {
    title: 'Əvvəlki mövzular',
    text: 'Yeni mövzu ilə birlikdə köhnə mövzulardan da təkrar gəlir.',
  },
  {
    title: 'Aydın nəticə',
    text: 'Düzgün, səhv və boş cavablar mövzu üzrə ayrılır.',
  },
];

const RIGHT = [
  {
    title: 'Müəllimlə birlikdə',
    text: 'Müəllim sınağı yaradır, şagird həll edir, nəticə eyni yerdə qalır.',
  },
  {
    title: 'Pulsuz hazırlıq',
    text: 'Həftəlik sınaqlar abituriyent üçün ödənişsizdir.',
  },
];

function Points({ items }) {
  return (
    <div>
      {items.map((item) => (
        <article key={item.title} className="ep-point">
          <h3>{item.title}</h3>
          <p>{item.text}</p>
        </article>
      ))}
    </div>
  );
}

export default function Distinctive() {
  return (
    <section className="ep-distinct" id="ferq" aria-labelledby="ep-distinct-title">
      <div className="ep-distinct-inner">
        <div className="ep-distinct-top">
          <h2 id="ep-distinct-title">ExamPulse-u fərqli edən nədir?</h2>
          <div className="ep-distinct-intro">
            <p>
              ExamPulse sınaq nəticəsini yalnız balla saxlamır. Hansı mövzuda güclü,
              hansında zəif olduğunu göstərir və növbəti addımı aydın edir.
            </p>
            <Link to="/#elaqe">ExamPulse haqqında daha çox →</Link>
          </div>
        </div>
        <div className="ep-distinct-grid">
          <Points items={LEFT} />
          <Points items={RIGHT} />
          <img src="/home-campus.jpg" alt="Məktəb həyəti və ağaclı yol" />
        </div>
      </div>
    </section>
  );
}
