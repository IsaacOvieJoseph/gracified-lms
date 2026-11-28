const getExamMaxScore = (questions = []) => questions.reduce(
    (total, question) => total + (question.questionType === 'dropdown' ? 0 : (question.maxScore || 1)),
    0
);

const gradeExamAnswers = (questions, answers = {}) => {
    let totalScore = 0;
    const processedAnswers = questions.map((question, questionIndex) => {
        const questionId = question._id?.toString();
        const studentAnswer = questionId && Object.prototype.hasOwnProperty.call(answers, questionId)
            ? answers[questionId]
            : answers[questionIndex];
        const score = question.questionType === 'mcq' && studentAnswer === question.correctOption
            ? (question.maxScore || 1)
            : 0;
        totalScore += score;
        return {
            questionId,
            questionIndex,
            answer: studentAnswer,
            score
        };
    });

    return {
        totalScore,
        maxPossible: getExamMaxScore(questions),
        processedAnswers
    };
};

module.exports = { getExamMaxScore, gradeExamAnswers };
