import JSZip from 'jszip';
import { latexToPlain } from './examPaperText.js';
import { parseQuestionImage, questionIsPipelineFullImage } from './questionImage.js';

const TEMPLATE_URL = '/quiz/sinaq_template_exampulse.docx';

function xmlText(value) {
  return String(value || '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function optionBody(opt) {
  return latexToPlain(String(opt?.optionText || opt?.OptionText || opt?.text || opt?.Text || ''))
    .replace(/^[A-F][)\.\-:]\s*/i, '')
    .trim();
}

function questionStem(question) {
  const raw = question?.text || question?.Text || question?.questionText || question?.QuestionText || '';
  return latexToPlain(raw).trim();
}

function subjectLine(subject) {
  const name = String(subject || 'Riyaziyyat').trim() || 'Riyaziyyat';
  return name.toLocaleUpperCase('az');
}

function stemParagraph(index, text) {
  return `<w:p><w:pPr><w:keepNext/><w:keepLines/><w:tabs><w:tab w:val="left" w:pos="425"/></w:tabs><w:ind w:left="425" w:hanging="425"/></w:pPr><w:r><w:rPr><w:b/><w:bCs/><w:color w:val="A51C30"/></w:rPr><w:t>${index}.</w:t></w:r><w:r><w:tab/></w:r><w:r><w:t xml:space="preserve">${xmlText(text)}</w:t></w:r></w:p>`;
}

function optionsParagraph(options) {
  const letters = ['A', 'B', 'C', 'D', 'E'];
  const rows = letters.map((letter, index) => {
    const body = optionBody(options[index]);
    if (!body && !options[index]) return '';
    const tab = index ? '<w:r><w:tab/></w:r>' : '';
    return `${tab}<w:r><w:rPr><w:b/><w:bCs/><w:color w:val="A51C30"/></w:rPr><w:t>${letter})</w:t></w:r><w:r><w:rPr><w:color w:val="111111"/></w:rPr><w:t xml:space="preserve"> ${xmlText(body || '___')}</w:t></w:r>`;
  }).filter(Boolean);
  if (!rows.length) return '';
  return `<w:p><w:pPr><w:tabs><w:tab w:val="left" w:pos="1300"/><w:tab w:val="left" w:pos="2175"/><w:tab w:val="left" w:pos="3050"/><w:tab w:val="left" w:pos="3925"/></w:tabs><w:spacing w:after="3200"/><w:ind w:left="425"/></w:pPr>${rows.join('')}</w:p>`;
}

function figureBox() {
  return `<w:p><w:pPr><w:keepNext/><w:pBdr><w:top w:val="dashed" w:sz="8" w:space="6" w:color="A51C30"/><w:left w:val="dashed" w:sz="8" w:space="6" w:color="A51C30"/><w:bottom w:val="dashed" w:sz="8" w:space="6" w:color="A51C30"/><w:right w:val="dashed" w:sz="8" w:space="6" w:color="A51C30"/></w:pBdr><w:spacing w:before="120" w:after="120"/><w:ind w:left="425" w:right="60"/><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:color w:val="8A8A8A"/></w:rPr><w:t xml:space="preserve">[Şəkil]</w:t></w:r></w:p>`;
}

function figureDrawing(relId, docId, name) {
  const cx = 3200400;
  const cy = 1800000;
  return `<w:p><w:pPr><w:keepNext/><w:spacing w:before="80" w:after="80"/><w:ind w:left="425"/><w:jc w:val="center"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${docId}" name="${xmlText(name)}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="0" name="${xmlText(name)}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${relId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
}

async function loadFigure(url) {
  if (!url || typeof fetch !== 'function') return null;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.length < 32) return null;
    const type = String(res.headers.get('content-type') || '');
    const ext = /jpe?g/i.test(type) || /\.jpe?g(\?|$)/i.test(url) ? 'jpeg' : 'png';
    return { bytes, ext };
  } catch {
    return null;
  }
}

function fillHeader(header, { grade, group, variant, sinaq }) {
  return header
    .replace('SİNİF  [__]', `SİNİF  ${xmlText(grade || '—')}`)
    .replace('QRUP  [__]', `QRUP  ${xmlText(group || '—')}`)
    .replace('VARİANT  [__]', `VARİANT  ${xmlText(variant || '1')}`)
    .replace('SINAQ [__]', `SINAQ ${xmlText(sinaq || '1')}`);
}

/**
 * Fill the ExamPulse sınaq Word template with real questions.
 * Header keeps the logo. Each question is numbered, then A–E on one line.
 */
export async function buildExamTemplateDocx(questions = [], meta = {}) {
  const source = meta.templateBuffer
    || await fetch(TEMPLATE_URL).then((res) => {
      if (!res.ok) throw new Error('Sınaq şablonu açılmadı.');
      return res.arrayBuffer();
    });
  const zip = await JSZip.loadAsync(source);
  let documentXml = await zip.file('word/document.xml').async('string');
  let headerXml = await zip.file('word/header1.xml').async('string');
  let rels = await zip.file('word/_rels/document.xml.rels').async('string');

  headerXml = fillHeader(headerXml, meta);
  documentXml = documentXml.replace('>RİYAZİYYAT<', `>${xmlText(subjectLine(meta.subject))}<`);
  if (!documentXml.includes('xmlns:pic=')) {
    documentXml = documentXml.replace(
      '<w:document ',
      '<w:document xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" ',
    );
  }

  const list = Array.isArray(questions) ? questions : [];
  const figures = await Promise.all(list.map((question) => loadFigure(parseQuestionImage(question))));
  const blocks = [];
  let relNum = 20;
  list.forEach((question, index) => {
    const stem = questionStem(question) || 'Sual';
    blocks.push(stemParagraph(index + 1, stem));
    const figure = figures[index];
    if (figure) {
      relNum += 1;
      const relId = `rId${relNum}`;
      const ext = figure.ext === 'jpeg' ? 'jpeg' : 'png';
      const media = `media/q${index + 1}.${ext}`;
      zip.file(`word/${media}`, figure.bytes);
      rels = rels.replace(
        '</Relationships>',
        `<Relationship Id="${relId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="${media}"/></Relationships>`,
      );
      blocks.push(figureDrawing(relId, 40 + index, `sual-${index + 1}.${ext}`));
    } else if (questionIsPipelineFullImage(question)) {
      blocks.push(figureBox());
    }
    const options = question?.options || question?.Options || [];
    blocks.push(optionsParagraph(options));
  });

  const bodyAt = documentXml.indexOf('<w:body>');
  const firstEnd = documentXml.indexOf('</w:p>', bodyAt);
  const sectAt = documentXml.indexOf('<w:sectPr');
  if (bodyAt < 0 || firstEnd < 0 || sectAt < 0) throw new Error('Sınaq şablonu oxunmadı.');
  documentXml = `${documentXml.slice(0, firstEnd + 6)}${blocks.join('')}${documentXml.slice(sectAt)}`;

  zip.file('word/document.xml', documentXml);
  zip.file('word/header1.xml', headerXml);
  zip.file('word/_rels/document.xml.rels', rels);
  return zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
}
