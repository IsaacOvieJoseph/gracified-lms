import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import {
    ArrowLeft,
    Save,
    CheckCircle2,
    AlertCircle,
    User,
    Mail,
    Clock,
    Award,
    ChevronRight,
    FileText
} from 'lucide-react';
import Layout from '../components/Layout';
import api from '../utils/api';
import Markdown from '../components/Markdown';

const ExamSubmissionDetail = () => {
    const { id } = useParams();
    const navigate = useNavigate();
    const [submission, setSubmission] = useState(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [theoryGrades, setTheoryGrades] = useState({});
    const [questionFeedback, setQuestionFeedback] = useState({});
    const [overallFeedback, setOverallFeedback] = useState('');

    useEffect(() => {
        fetchSubmission();
    }, [id]);

    const fetchSubmission = async () => {
        try {
            const response = await api.get(`/exams/submissions/detail/${id}`);
            setSubmission(response.data);

            // Initialize theory grades state
            const initialGrades = {};
            const initialFeedback = {};
            response.data.answers.forEach(ans => {
                const question = ans.questionId
                    ? response.data.examId.questions.find(item => String(item._id) === ans.questionId)
                    : response.data.examId.questions[ans.questionIndex];
                if (question?.questionType === 'theory') {
                    const questionKey = ans.questionId || String(ans.questionIndex);
                    initialGrades[questionKey] = ans.score;
                    initialFeedback[questionKey] = ans.feedback || '';
                }
            });
            setTheoryGrades(initialGrades);
            setQuestionFeedback(initialFeedback);
            setOverallFeedback(response.data.overallFeedback || '');
        } catch (error) {
            toast.error('Failed to fetch submission details');
            navigate('/exams');
        } finally {
            setLoading(false);
        }
    };

    const handleSaveGrades = async () => {
        setSaving(true);
        try {
            const examQuestions = submission.examId.questions;
            const questionGrades = Object.entries(theoryGrades).map(([questionKey, score]) => {
                const question = examQuestions.find(item => String(item._id) === questionKey);
                return {
                    index: question ? examQuestions.indexOf(question) : parseInt(questionKey, 10),
                    questionId: question?._id ? String(question._id) : undefined,
                    score: parseFloat(score),
                    feedback: questionFeedback[questionKey] || ''
                };
            });

            const response = await api.patch(`/exams/submissions/detail/${id}/grade`, {
                questionGrades,
                overallFeedback
            });
            toast.success(response.data.message);
            await fetchSubmission();
        } catch (error) {
            toast.error('Failed to update grades');
        } finally {
            setSaving(false);
        }
    };

    if (loading) {
        return (
            <Layout>
                <div className="flex items-center justify-center min-h-[60vh]">
                    <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-600"></div>
                </div>
            </Layout>
        );
    }

    if (!submission) return null;

    const exam = submission.examId;
    const maxScore = exam.questions.reduce((acc, q) =>
        acc + (q.questionType === 'dropdown' ? 0 : (q.maxScore || 1)), 0);
    const percentage = maxScore > 0 ? Math.round((submission.totalScore / maxScore) * 100) : 0;

    return (
        <Layout>
            <div className="max-w-5xl mx-auto space-y-8 pb-20">
                {/* Header */}
                <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-4">
                        <button
                            onClick={() => navigate(`/exams/${exam._id}/submissions`)}
                            className="p-2 hover:bg-muted/60 rounded-full transition-colors font-semibold"
                        >
                            <ArrowLeft className="w-6 h-6 text-muted-foreground" />
                        </button>
                        <div>
                            <h1 className="text-2xl font-semibold text-foreground leading-tight">Candidate Submission</h1>
                            <p className="text-muted-foreground font-medium">Assessing: {exam.title}</p>
                        </div>
                    </div>

                    <button
                        onClick={handleSaveGrades}
                        disabled={saving}
                        className="flex items-center space-x-2 px-6 py-2.5 bg-primary text-white rounded-xl font-semibold hover:bg-primary/90 transition-all shadow-none  disabled:opacity-50"
                    >
                        {saving ? <div className="animate-spin w-5 h-5 border-2 border-white border-t-transparent rounded-full" /> : <Save className="w-5 h-5" />}
                        <span>Save Grading</span>
                    </button>
                </div>

                {/* Candidate Info Card */}
                <div className="bg-card rounded-xl shadow-none border border-border p-8 flex flex-col md:flex-row gap-10">
                    <div className="flex-1 space-y-6">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                            <div className="space-y-1">
                                <label className="text-xs font-semibold text-muted-foreground tracking-wide">Full Name</label>
                                <div className="flex items-center text-lg font-semibold text-foreground">
                                    <User className="w-5 h-5 mr-3 text-primary" />
                                    {submission.studentId?.name || submission.candidateName}
                                </div>
                            </div>
                            <div className="space-y-1">
                                <label className="text-xs font-semibold text-muted-foreground tracking-wide">Email Address</label>
                                <div className="flex items-center text-lg font-semibold text-foreground">
                                    <Mail className="w-5 h-5 mr-3 text-primary" />
                                    {submission.studentId?.email || submission.candidateEmail || 'No email shared'}
                                </div>
                            </div>
                            <div className="space-y-1">
                                <label className="text-xs font-semibold text-muted-foreground tracking-wide">Submission Status</label>
                                <div className="flex items-center pt-1">
                                    {submission.status === 'graded' ? (
                                        <span className="px-3 py-1 bg-violet-100 text-violet-700 rounded-full text-xs font-semibold tracking-wide flex items-center">
                                        <CheckCircle2 className="w-3 h-3 mr-1" /> {exam.resultsPublished ? 'Graded & Published' : 'Graded — Awaiting Publication'}
                                        </span>
                                    ) : exam.questions.some(q => q.questionType === 'theory') ? (
                                        <span className="px-3 py-1 bg-amber-100 text-amber-700 rounded-full text-xs font-semibold tracking-wide flex items-center">
                                            <AlertCircle className="w-3 h-3 mr-1" /> Pending Review
                                        </span>
                                    ) : (
                                        <span className="px-3 py-1 bg-emerald-100 text-emerald-700 rounded-full text-xs font-semibold tracking-wide flex items-center">
                                            <CheckCircle2 className="w-3 h-3 mr-1" /> Finalized
                                        </span>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>
                    <div className="w-full md:w-64 bg-muted rounded-xl p-6 flex flex-col items-center justify-center text-center border border-border">
                        <span className="text-xs font-semibold text-muted-foreground tracking-wide mb-2">Final Performance</span>
                        {maxScore > 0 ? (
                            <>
                                <div className="text-5xl font-semibold text-primary mb-1">{percentage}%</div>
                                <div className="text-sm font-semibold text-muted-foreground">{submission.totalScore} / {maxScore} pts</div>
                            </>
                        ) : (
                            <div className="text-sm font-semibold text-muted-foreground">Information only — no scored questions</div>
                        )}
                    </div>
                </div>

                {/* Question List */}
                <div className="space-y-6">
                    <h3 className="text-xl font-semibold text-foreground tracking-tight flex items-center">
                        <FileText className="w-6 h-6 mr-3 text-primary" />
                        Response Analysis
                    </h3>

                    {submission.answers.map((ans, idx) => {
                        const question = ans.questionId
                            ? exam.questions.find(item => String(item._id) === ans.questionId)
                            : exam.questions[ans.questionIndex];
                        if (!question) return null;

                        const isTheory = question.questionType === 'theory';
                        const isInformational = question.questionType === 'dropdown';
                        const isCorrect = !isTheory && ans.answer === question.correctOption;
                        const questionKey = ans.questionId || String(ans.questionIndex);

                        return (
                            <div key={idx} className={`bg-card rounded-xl shadow-none border ${isTheory ? 'border-primary/20' : 'border-border'} overflow-hidden`}>
                                <div className={`${isTheory ? 'bg-primary/10' : 'bg-muted'} px-8 py-4 border-b border-border flex items-center justify-between`}>
                                    <div className="flex items-center space-x-3">
                                        <span className="w-8 h-8 rounded-full bg-background border border-border text-foreground flex items-center justify-center font-semibold text-sm shadow-none">
                                            {idx + 1}
                                        </span>
                                        <span className="text-xs font-semibold text-muted-foreground tracking-wide">
                                            {isTheory ? 'Theory Question' : isInformational ? 'Candidate Information' : 'Multiple Choice'}
                                        </span>
                                    </div>
                                    <div className="flex items-center space-x-4">
                                        {isTheory ? (
                                            <div className="flex items-center space-x-2">
                                                <input
                                                    type="number"
                                                    max={question.maxScore}
                                                    min="0"
                                                    step="0.5"
                                                    value={theoryGrades[questionKey] || 0}
                                                    onChange={(e) => setTheoryGrades({
                                                        ...theoryGrades,
                                                        [questionKey]: e.target.value
                                                    })}
                                                    className="w-20 px-3 py-1 bg-background border border-border rounded-xl font-semibold text-primary focus:ring-2 focus:ring-primary/40 outline-none"
                                                />
                                                <span className="text-sm font-semibold text-muted-foreground text-nowrap">/ {question.maxScore} Score</span>
                                            </div>
                                        ) : isInformational ? (
                                            <span className="px-4 py-1 rounded-full bg-primary/10 text-primary text-xs font-semibold">Information only</span>
                                        ) : (
                                            <div className={`px-4 py-1 rounded-full text-xs font-semibold tracking-wide ${isCorrect ? 'bg-emerald-500/15 text-emerald-600' : 'bg-rose-500/15 text-rose-600'}`}>
                                                {isCorrect ? `Correct (+${ans.score})` : 'Incorrect (0)'}
                                            </div>
                                        )}
                                    </div>
                                </div>

                                <div className="p-8 space-y-6">
                                    <div className="space-y-2">
                                        <label className="text-xs font-semibold text-muted-foreground tracking-wide">Question Statement</label>
                                        <div className="text-lg font-semibold text-foreground leading-snug"><Markdown>{question.questionText}</Markdown></div>
                                    </div>

                                    <div className="space-y-4">
                                        <label className="text-xs font-semibold text-muted-foreground tracking-wide">Candidate Answer</label>
                                        {isTheory ? (
                                            <div className="p-6 bg-muted rounded-xl border border-border font-medium text-foreground leading-relaxed">
                                                {ans.answer || 'No answer provided'}
                                            </div>
                                        ) : isInformational ? (
                                            <div className="p-6 bg-muted rounded-xl border border-border font-medium text-foreground leading-relaxed">
                                                {ans.answer || 'No option selected'}
                                            </div>
                                        ) : (
                                            <div className="flex items-center gap-4">
                                                <div className={`px-6 py-3 rounded-xl font-semibold flex items-center ${isCorrect ? 'bg-emerald-500/15 text-emerald-600 ring-1 ring-emerald-500/20' : 'bg-rose-500/15 text-rose-600 ring-1 ring-rose-500/20'}`}>
                                                    {ans.answer || 'No Choice Selected'}
                                                </div>
                                                <ChevronRight className="w-5 h-5 text-muted-foreground/40" />
                                                <div className="px-6 py-3 bg-primary/10 text-primary rounded-xl font-semibold flex items-center ring-1 ring-primary/20">
                                                    Correct: {question.correctOption}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                    {isTheory && (
                                        <div className="space-y-2">
                                            <label className="text-xs font-semibold text-muted-foreground tracking-wide">
                                                Examiner feedback for this response
                                            </label>
                                            <textarea
                                                rows={3}
                                                value={questionFeedback[questionKey] || ''}
                                                onChange={(event) => setQuestionFeedback({
                                                    ...questionFeedback,
                                                    [questionKey]: event.target.value
                                                })}
                                                placeholder="Add feedback for the candidate..."
                                                className="w-full rounded-xl border border-border bg-background p-4 text-sm text-foreground outline-none focus:ring-2 focus:ring-primary/30"
                                            />
                                        </div>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>

                <section className="space-y-3 rounded-xl border border-border bg-card p-6">
                    <label htmlFor="overall-exam-feedback" className="text-sm font-semibold text-foreground">
                        Overall examiner comment
                    </label>
                    <textarea
                        id="overall-exam-feedback"
                        rows={4}
                        value={overallFeedback}
                        onChange={(event) => setOverallFeedback(event.target.value)}
                        placeholder="Add an overall comment for the candidate..."
                        className="w-full rounded-xl border border-border bg-background p-4 text-sm text-foreground outline-none focus:ring-2 focus:ring-primary/30"
                    />
                </section>
            </div>
        </Layout>
    );
};

export default ExamSubmissionDetail;
