import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import JSZip from 'jszip';
import { buildExamTemplateDocx } from './examTemplateDocx.js';

const template = readFileSync(new URL('../../public/quiz/sinaq_template_exampulse.docx', import.meta.url));

describe('buildExamTemplateDocx', () => {
  it('fills the ExamPulse template with real questions', async () => {
    const blob = await buildExamTemplateDocx([
      {
        text: 'Üçbucağın sahəsi nə qədərdir?',
        options: [
          { optionText: '12' },
          { optionText: '18' },
          { optionText: '24' },
          { optionText: '30' },
          { optionText: '36' },
        ],
      },
    ], {
      templateBuffer: template,
      subject: 'Riyaziyyat',
      grade: '9',
      variant: '2',
      sinaq: '1',
    });
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const doc = await zip.file('word/document.xml').async('string');
    const header = await zip.file('word/header1.xml').async('string');
    assert.match(doc, /RİYAZİYYAT/);
    assert.match(doc, /Üçbucağın sahəsi/);
    assert.match(doc, /A\)/);
    assert.match(doc, /> 18</);
    assert.doesNotMatch(doc, /\[Sualın mətni\]/);
    assert.match(header, /SİNİF  9/);
    assert.match(header, /VARİANT  2/);
    assert.doesNotMatch(header, /\[__\]/);
    assert.ok(zip.file('word/media/logo.png'));
  });
});
