import { saveAs } from 'file-saver';
import { buildExamTemplateDocx } from './examTemplateDocx';

export async function exportExamToDocx(exam, questions) {
  const blob = await buildExamTemplateDocx(questions, {
    subject: exam?.subjectName || exam?.subject || 'Riyaziyyat',
    grade: exam?.grade || exam?.Grade || '',
    variant: '1',
    sinaq: '1',
  });
  const safe = String(exam?.title || 'imtahan').replace(/[^\w\-əöüğçşıİƏÖÜĞÇŞ]+/gi, '_');
  saveAs(blob, `${safe}.docx`);
}
