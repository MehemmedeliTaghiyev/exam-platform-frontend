import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  canonicalBankTopic,
  examBlobMatchesTopic,
  fromBankTopicAttempts,
  resolveBankTopics,
} from './bankTopics.js';
import { examMatchesTopicTitle, examsMatchingTopic } from './dailyTopicQuiz.js';

describe('bank topic exact match', () => {
  it('maps Funksiyalar to the graphs chapter, not every function-word chapter', () => {
    assert.equal(canonicalBankTopic('Funksiyalar'), 'Funksiyalar və qrafiklər');
    assert.deepEqual(resolveBankTopics('Funksiyalar'), ['Funksiyalar və qrafiklər']);
    assert.deepEqual(resolveBankTopics('Functions'), ['Funksiyalar və qrafiklər']);
  });

  it('does not treat trigonometric or log chapters as Funksiyalar', () => {
    const want = resolveBankTopics('Funksiyalar')[0];
    assert.equal(want, 'Funksiyalar və qrafiklər');
    assert.equal(canonicalBankTopic('Üstlü və loqarifmik funksiyalar'), 'Üstlü və loqarifmik funksiyalar');
    assert.equal(
      canonicalBankTopic('Triqonometrik funksiyalar. Triqonometrik tənliklər'),
      'Triqonometrik funksiyalar. Triqonometrik tənliklər',
    );
  });

  it('from-bank retries never drop the topic filter', () => {
    assert.deepEqual(fromBankTopicAttempts('Funksiyalar'), [['Funksiyalar və qrafiklər']]);
    assert.deepEqual(fromBankTopicAttempts(''), []);
    assert.ok(!fromBankTopicAttempts('Üçbucaqlar').some((row) => row == null || row.length === 0));
  });

  it('exam blob substring does not attach other function chapters', () => {
    const graphs = 'Riyaziyyat · Sınaq · Funksiyalar və qrafiklər';
    const trig = 'Riyaziyyat · Sınaq · Triqonometrik funksiyalar. Triqonometrik tənliklər';
    const log = 'Riyaziyyat · Sınaq · Üstlü və loqarifmik funksiyalar';
    assert.equal(examBlobMatchesTopic(graphs, 'Funksiyalar'), true);
    assert.equal(examBlobMatchesTopic(trig, 'Funksiyalar'), false);
    assert.equal(examBlobMatchesTopic(log, 'Funksiyalar'), false);
    assert.equal(examBlobMatchesTopic(trig, 'Triqonometrik funksiyalar. Triqonometrik tənliklər'), true);
  });

  it('student topic section lists only papers for that chapter', () => {
    const exams = [
      { id: 1, title: 'Sınaq · Funksiyalar və qrafiklər' },
      { id: 2, title: 'Sınaq · Üstlü və loqarifmik funksiyalar' },
      { id: 3, title: 'Sınaq · Üçbucaqlar' },
    ];
    assert.deepEqual(
      examsMatchingTopic(exams, 'Funksiyalar').map((e) => String(e.id)),
      ['1'],
    );
    assert.equal(examMatchesTopicTitle(exams[1], 'Funksiyalar'), false);
    assert.equal(examMatchesTopicTitle(exams[2], 'Üçbucaqlar'), true);
  });
});
