import { CONTACT_EMAIL, CONTACT_MAILTO } from '../../lib/contact';

const mail = `[${CONTACT_EMAIL}](${CONTACT_MAILTO})`;

export const KINDS = [
  { id: 'privacy', label: 'Məxfilik' },
  { id: 'terms', label: 'Şərtlər' },
  { id: 'support', label: 'Dəstək' },
  { id: 'account', label: 'Hesab' },
];

export const DOCS = [
  {
    path: '/privacy',
    kind: 'privacy',
    crumb: 'Məxfilik bəyanatı',
    title: 'ExamPulse məxfilik bəyanatı',
    updated: '8 dekabr 2026',
    intro: [
      'Bu məxfilik bəyanatı («Bəyanat») ExamPulse-un şəxsi məlumatı necə topladığını və nə üçün istifadə etdiyini izah edir. «ExamPulse» və «biz» dedikdə exampulse.az saytı, ExamPulse mobil tətbiqi və onlara bağlı imtahan xidmətləri nəzərdə tutulur.',
      'ExamPulse-un [məxfilik prinsipləri](/privacy#prinsipler) şəxsi məlumatla işin qısa qaydalarıdır. Başqa səhifədəki qısa qeyd bu bəyanatdan fərqli görünsə, bu bəyanat əsas götürülür.',
      'Bu bəyanatda «şəxsi məlumat» müəyyən bir şəxsə aid olan və ya onu tanıdan məlumatdır. Şəxs ad, e-poçt, telefon nömrəsi və ya ona məxsus imtahan nəticəsi ilə tanına bilər.',
    ],
    sections: [
      {
        id: 'toplama',
        title: 'Məlumatı necə toplayırıq və istifadə edirik',
        body: [
          'Hesab yaradılarkən ad, soyad, e-poçt və şifrə alınır. Müəllim hesabında konum, fənn və telefon da yazılır. Şagird qrupa qoşularkən ata adı, WhatsApp nömrəsi, universitet, ixtisas və sinif əlavə oluna bilər.',
          'Bu məlumat hesabı açmaq, imtahanı göstərmək, nəticəni hesabatda saxlamaq, qrupu idarə etmək və dəstək məktubuna cavab vermək üçün istifadə olunur.',
          'Reklam izləməsi yoxdur. Şəxsi məlumat satılmır və reklam şəbəkəsinə ötürülmür.',
        ],
      },
      {
        id: 'saxlama',
        title: 'Nə saxlanılır',
        body: [
          'Şagird və müəllimin imtahanı, qrupu və nəticəsi tətbiqin işləməsi üçün saxlanılır.',
          '«E-poçtu yadda saxla» seçimi ünvanı yalnız həmin cihazda saxlayır.',
          'Hesab silinəndə hesab, imtahan nəticələri və qrup əlaqəsi silinir. Qanun saxlamağı tələb edən qeyd istisna ola bilər.',
        ],
      },
      {
        id: 'odenis',
        title: 'Ödəniş məlumatı',
        body: [
          'Kart nömrəsi ExamPulse-da saxlanılmır. Ödənişi ödəniş provayderi emal edir.',
          'Mağaza abunəliyi Apple və Google qaydalarına tabedir.',
        ],
      },
      {
        id: 'huquq',
        title: 'Sizin hüquqlarınız',
        body: [
          `Məlumatınızı görmək, düzəltmək və ya silinməsini istəmək üçün ${mail} ünvanına yazın.`,
          'Məktubda qeydiyyat e-poçtunuzu və rolunuzu (şagird və ya müəllim) qeyd edin.',
          'Hesabın silinməsi [Hesabı sil](/delete-account) səhifəsində izah olunur.',
        ],
      },
      {
        id: 'usaqlar',
        title: 'Uşaqlar',
        body: [
          'Uşaq hesabını valideyn və ya məktəb nəzarəti ilə açmaq tövsiyə olunur.',
          'Müəllim yalnız öz qrupundakı şagirdin imtahan və nəticə məlumatını görür.',
        ],
      },
      {
        id: 'prinsipler',
        title: 'Məxfilik prinsipləri',
        body: [
          'Yalnız imtahan xidməti üçün lazım olan məlumat toplanır.',
          'Məlumat reklama verilmir.',
          'Şagird nəticəsini qrup müəllimi və hesabın sahibi görür.',
          `Sorğu e-poçtla cavablandırılır: ${mail}.`,
        ],
      },
      {
        id: 'sagird',
        title: 'Şagird məlumatı',
        body: [
          'Şagird hesabında ad, əlaqə, sinif, qrup və imtahan nəticəsi saxlanılır.',
          'Nəticə gündəlik sınaq, həftəlik imtahan və mövzu üzrə faiz hesabatı üçündür.',
        ],
      },
      {
        id: 'muellim',
        title: 'Müəllim məlumatı',
        body: [
          'Müəllim hesabında ad, fənn, konum, telefon və yaratdığı imtahanlar saxlanılır.',
          'Müəllim öz qrupunun nəticəsini görür. Başqa qrupun məlumatı açılmır.',
        ],
      },
      {
        id: 'elaqe',
        title: 'Bizimlə əlaqə',
        body: [
          `Məxfilik sorğusu üçün ${mail} ünvanına yazın.`,
          'Başqa suallar [Dəstək](/support) səhifəsindədir.',
        ],
      },
    ],
  },
  {
    path: '/terms',
    kind: 'terms',
    crumb: 'İstifadə şərtləri',
    title: 'İstifadə şərtləri',
    updated: '8 dekabr 2026',
    intro: [
      'Bu şərtlər ExamPulse-dan necə istifadə olunduğunu qısa yazır. Hesab açmaqla şərtləri qəbul etmiş olursunuz.',
    ],
    sections: [
      {
        id: 'meqsed',
        title: 'Nə üçündür',
        body: ['ExamPulse imtahan hazırlamaq, həll etmək və nəticəyə baxmaq üçündür.'],
      },
      {
        id: 'mezmun',
        title: 'Məzmun hüququ',
        body: ['İmtahan məzmununun hüququ müəllimə və ya məktəbə məxsusdur.'],
      },
      {
        id: 'qadagan',
        title: 'Qadağalar',
        body: ['Tətbiqi sui-istifadə, başqasının hesabına girmək və ya imtahanı pozmaq qadağandır. Hesab məlumatı düzgün olmalıdır.'],
      },
      {
        id: 'odenisler',
        title: 'Ödənişlər',
        body: ['Mağaza abunəlikləri platforma qaydalarına tabedir. Bəzi xidmətlər ödənişli ola bilər. Kart nömrəsi ExamPulse-da saxlanılmır.'],
      },
    ],
  },
  {
    path: '/support',
    kind: 'support',
    crumb: 'Dəstək',
    title: 'Dəstək',
    updated: '8 dekabr 2026',
    intro: [
      'Giriş, ödəniş, qrup və imtahan sualları üçün bizə yazın. Cavab e-poçtla göndərilir.',
    ],
    sections: [
      {
        id: 'yazin',
        title: 'Necə yazmaq',
        body: [
          `Telefon zəngi yoxdur. Məktubu ${mail} ünvanına göndərin və hesab e-poçtunuzu qeyd edin.`,
        ],
      },
    ],
  },
  {
    path: '/delete-account',
    kind: 'account',
    crumb: 'Hesabı sil',
    title: 'Hesabı sil',
    updated: '8 dekabr 2026',
    intro: [
      'Hesabın silinməsini e-poçtla istəyə bilərsiniz. Mövzu sətri: «Hesabı sil».',
    ],
    sections: [
      {
        id: 'mektub',
        title: 'Nə yazmalısınız',
        body: [
          `E-poçtda qeydiyyat ünvanınızı və rolunuzu (şagird və ya müəllim) yazın. Ünvan: ${mail}.`,
        ],
      },
      {
        id: 'silinir',
        title: 'Nə silinir',
        body: [
          'Tələbdən sonra hesab, imtahan nəticələri və qrup əlaqəsi silinir. Qanuni saxlanılmalı qeydlər istisna ola bilər.',
        ],
      },
    ],
  },
];

export const DOC_BY_PATH = Object.fromEntries(DOCS.map((doc) => [doc.path, doc]));

export function plainText(text) {
  return String(text || '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
}

export function docHaystack(doc) {
  return [
    doc.title,
    ...doc.intro,
    ...doc.sections.flatMap((section) => [section.title, ...section.body]),
  ].map(plainText).join('\n');
}
