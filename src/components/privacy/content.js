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
          'Hesab açılarkən ad, soyad, e-poçt və şifrə yazılır. Müəllim hesabında konum, fənn və telefon da alınır. Şagird qrupa qoşularkən ata adı, WhatsApp nömrəsi, universitet, ixtisas və sinif əlavə oluna bilər.',
          'İmtahan cavabları, nəticə faizi, qrup və gündəlik sınaq qeydi xidmətin işləməsi üçün saxlanılır. Bu məlumat hesabı açmaq, sınağı göstərmək və nəticəni hesabatda saxlamaq üçündür.',
          'Məlumatı sizdən birbaşa alırıq: qeydiyyat forması, qoşulma dəvəti və imtahan ekranı. Reklam şəbəkəsindən məlumat almırıq.',
        ],
      },
      {
        id: 'kuki',
        title: 'Onlayn fəaliyyət, kukilər və avtomatik toplanan məlumat',
        body: [
          'Girişdən sonra sessiya açarı cihazınızda saxlanılır ki, kabinet açıq qalsın. «E-poçtu yadda saxla» seçimi ünvanı yalnız həmin cihazda saxlayır və istənilən vaxt silinə bilər.',
          'Reklam kukisi və üçüncü tərəf izləməsi yoxdur. Sayt səhifə gəzintisini reklam profilinə çevirmir.',
          'Təhlükəsizlik üçün server qısa texniki qeyd saxlaya bilər: vaxt, sorğunun ünvanı və uğursuz giriş cəhdi. Bu qeyd hesabı qorumaq üçündür, satılmır.',
        ],
      },
      {
        id: 'istifade',
        title: 'Şəxsi məlumatınızı necə istifadə edirik',
        body: [
          'Məlumat imtahanı açmaq, nəticəni göstərmək, qrupu idarə etmək və dəstək məktubuna cavab vermək üçün istifadə olunur.',
          'Hesabın təhlükəsizliyini yoxlamaq və sui-istifadəni dayandırmaq üçün də istifadə oluna bilər. Məsələn, başqasının hesabına girmə cəhdi.',
          'Şəxsi məlumat reklam üçün istifadə olunmur və reklam şəbəkəsinə ötürülmür.',
        ],
      },
      {
        id: 'bolus',
        marks: ['sagird', 'muellim'],
        title: 'Şəxsi məlumatınızı kimlə bölüşürük',
        body: [
          'Şagirdin adını, sinfini, qrupunu və imtahan nəticəsini yalnız onun qrup müəllimi görür. Nəticə gündəlik sınaq, həftəlik imtahan və mövzu üzrə faiz hesabatı üçündür. Başqa qrupun müəllimi bu məlumatı görmür.',
          'Müəllim hesabında ad, fənn, konum, telefon və yaratdığı imtahanlar saxlanılır. Müəllim öz qrupunun nəticəsini görür. Şagird müəllimin şifrəsini və ya başqa qrupun siyahısını görmür.',
          'İnzibatçı hesabı idarə etmək üçün lazım olan qeydləri görür. Ödənişdə kart nömrəsi ExamPulse-da saxlanılmır; onu ödəniş provayderi emal edir.',
          'Məlumatı satmırıq. Qanun tələb etdikdə aidiyyəti orqana açıla bilər.',
        ],
      },
      {
        id: 'prinsipler',
        title: 'Digər məxfilik qaydaları',
        body: [
          'Bu bəyanat ExamPulse-un əsas məxfilik mətnidir. [İstifadə şərtləri](/terms), [hesabın silinməsi](/delete-account) və [dəstək](/support) səhifələri onunla birlikdə oxunur.',
          'Mağaza abunəliyi Apple və Google qaydalarına tabedir. Uşaq hesabını valideyn və ya məktəb nəzarəti ilə açmaq tövsiyə olunur.',
          'Yalnız imtahan xidməti üçün lazım olan məlumat toplanır. Məlumat reklama verilmir.',
        ],
      },
      {
        id: 'saxlama',
        title: 'Məlumatın saxlanma müddəti',
        body: [
          'Hesab, imtahan və qrup qeydi hesab açıq qaldığı müddətdə saxlanılır.',
          'Silinmə tələbindən sonra hesab, imtahan nəticələri və qrup əlaqəsi silinir. Qanun saxlamağı tələb edən qeyd istisna ola bilər.',
          'Cihazda yadda saxlanmış e-poçt ExamPulse serverinə ayrıca göndərilmir. Onu brauzerin yaddaşı təmizlənəndə və ya seçim söndürüləndə silinir.',
        ],
      },
      {
        id: 'transfer',
        title: 'Beynəlxalq ötürülmə',
        body: [
          'ExamPulse Azərbaycanda şagird və müəllimlər üçündür. Sayt və poçt xidməti Azərbaycandan kənarda yerləşən serverdə işləyə bilər.',
          'Bu halda məlumat yalnız imtahan xidmətini göstərmək, ehtiyat nüsxəsini saxlamaq və dəstək məktubunu çatdırmaq üçün ötürülür.',
          'Kart məlumatı ExamPulse serverinə yazılmır. Ödəniş provayderi öz qaydası ilə emal edir.',
        ],
      },
      {
        id: 'huquq',
        title: 'Sizin hüquqlarınız',
        body: [
          `Məlumatınızı görmək, düzəltmək və ya silinməsini istəmək üçün ${mail} ünvanına yazın. Məktubda qeydiyyat e-poçtunuzu və rolunuzu (şagird və ya müəllim) qeyd edin.`,
          'Hesabın silinməsi addımları [Hesabı sil](/delete-account) səhifəsindədir. Sorğuya e-poçtla cavab verilir.',
          'Şifrəni unutmusunuzsa, giriş səhifəsindəki bərpa addımından istifadə edin. ExamPulseKey yalnız inzibatçı üçündür və şagird və ya müəllim kabinetini açmır.',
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
