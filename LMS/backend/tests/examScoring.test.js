const test = require('node:test');
const assert = require('node:assert/strict');

const { getExamMaxScore, gradeExamAnswers } = require('../utils/examScoring');

test('dropdown questions are captured by stable ID and excluded from exam scoring', () => {
    const questions = [
        { _id: 'mcq-id', questionType: 'mcq', correctOption: 'A', maxScore: 2 },
        { _id: 'info-id', questionType: 'dropdown', options: ['A', 'B'], maxScore: 0 },
        { _id: 'theory-id', questionType: 'theory', maxScore: 5 }
    ];

    const result = gradeExamAnswers(questions, {
        'mcq-id': 'A',
        'info-id': 'B',
        'theory-id': 'Written response'
    });

    assert.equal(result.totalScore, 2);
    assert.equal(result.maxPossible, 7);
    assert.equal(result.processedAnswers[1].answer, 'B');
    assert.equal(result.processedAnswers[1].score, 0);
    assert.equal(result.processedAnswers[1].questionId, 'info-id');
    assert.equal(getExamMaxScore([{ questionType: 'dropdown', maxScore: 3 }]), 0);
});

test('legacy index-keyed answers remain supported', () => {
    const result = gradeExamAnswers(
        [{ _id: 'question-id', questionType: 'mcq', correctOption: 'yes', maxScore: 1 }],
        { 0: 'yes' }
    );

    assert.equal(result.totalScore, 1);
    assert.equal(result.processedAnswers[0].answer, 'yes');
});
