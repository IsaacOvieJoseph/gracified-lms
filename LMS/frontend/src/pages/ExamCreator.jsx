import React, { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import {
    Save,
    ArrowLeft,
    Plus,
    Trash2,
    Clock,
    Globe,
    Lock,
    Layout as LayoutIcon,
    ChevronDown,
    ChevronUp,
    CheckCircle2,
    AlertCircle,
    HelpCircle,
    Eye,
    GripVertical,
    ArrowUp,
    ArrowDown,
    X
} from 'lucide-react';
import Layout from '../components/Layout';
import api from '../utils/api';
import FormFieldHelp from '../components/FormFieldHelp';
import AIAssistantPanel from '../components/AIAssistantPanel';
import { Sparkles } from 'lucide-react';
import MarkdownEditor from '../components/MarkdownEditor';
import { consumeGracyPrefill } from '../utils/gracyPrefill';

const createDraftQuestionKey = () => `draft-${Date.now()}-${Math.random().toString(36).slice(2)}`;

const ExamCreator = () => {
    const navigate = useNavigate();
    const { id } = useParams();
    const isEditing = !!id;

    const [loading, setLoading] = useState(false);
    const [classrooms, setClassrooms] = useState([]);
    const [showAIPanel, setShowAIPanel] = useState(false);
    const [draggedQuestionIndex, setDraggedQuestionIndex] = useState(null);
    const [formData, setFormData] = useState({
        title: '',
        description: '',
        duration: 60,
        accessMode: 'registered',
        isPublished: false,
        resultPublishTime: '',
        classId: '',
        dueDate: '',
        questions: [
            {
                _draftKey: createDraftQuestionKey(),
                questionText: '',
                questionType: 'mcq',
                options: ['', '', '', ''],
                correctOptionIndex: 0,
                maxScore: 1
            }
        ]
    });

    useEffect(() => {
        fetchClassrooms();
        if (isEditing) {
            fetchExam();
        }
    }, [id]);

    // Gracy → create-form handoff: seed the exam form from an AI draft.
    useEffect(() => {
        const examPrefill = consumeGracyPrefill('exam');
        if (examPrefill) {
            const questions = (examPrefill.questions || []).map((q) => ({
                _draftKey: createDraftQuestionKey(),
                questionText: q.questionText || '',
                questionType: q.questionType || 'mcq',
                options: Array.isArray(q.options) && (q.questionType === 'dropdown' ? q.options.length >= 2 : q.options.length >= 4)
                    ? (q.questionType === 'dropdown' ? q.options.map(o => o || '') : q.options.slice(0, 4).map(o => o || ''))
                    : (q.questionType === 'theory' ? [] : ['', '', '', '']),
                correctOptionIndex: typeof q.correctOptionIndex === 'number'
                    ? q.correctOptionIndex
                    : Array.isArray(q.options) ? Math.max(0, q.options.indexOf(q.correctOption)) : 0,
                maxScore: q.questionType === 'dropdown' ? 0 : (q.maxScore || 1),
            }));
            setFormData((prev) => ({
                ...prev,
                title: examPrefill.title || prev.title,
                description: examPrefill.description || prev.description,
                duration: examPrefill.duration || prev.duration,
                questions: questions.length ? questions : prev.questions,
            }));
        }
    }, []);

    const fetchClassrooms = async () => {
        try {
            const response = await api.get('/classrooms');
            setClassrooms(response.data.classrooms || []);
        } catch (error) {
            console.error('Failed to fetch classrooms');
        }
    };

    const fetchExam = async () => {
        setLoading(true);
        try {
            const response = await api.get(`/exams/${id}`);
            const exam = response.data;

            // Map correctOption text back to index for internal state
            const mappedQuestions = exam.questions.map(q => ({
                ...q,
                correctOptionIndex: (q.options || []).indexOf(q.correctOption),
                maxScore: q.questionType === 'dropdown' ? 0 : (q.maxScore || 1)
            }));

            setFormData({
                ...exam,
                questions: mappedQuestions
            });
            if (exam.title) {
                localStorage.setItem(`bc_${id}`, exam.title);
            }
        } catch (error) {
            toast.error('Failed to fetch exam details');
            navigate('/exams');
        } finally {
            setLoading(false);
        }
    };

    const addQuestion = () => {
        setFormData({
            ...formData,
            questions: [
                ...formData.questions,
                {
                    _draftKey: createDraftQuestionKey(),
                    questionText: '',
                    questionType: 'mcq',
                    options: ['', '', '', ''],
                    correctOptionIndex: 0,
                    maxScore: 1
                }
            ]
        });
    };

    const removeQuestion = (index) => {
        if (formData.questions.length === 1) {
            toast.error('At least one question is required');
            return;
        }
        const newQuestions = [...formData.questions];
        newQuestions.splice(index, 1);
        setFormData({ ...formData, questions: newQuestions });
    };

    const handleQuestionChange = (index, field, value) => {
        const newQuestions = [...formData.questions];
        newQuestions[index][field] = value;
        setFormData({ ...formData, questions: newQuestions });
    };

    const handleOptionChange = (qIndex, oIndex, value) => {
        const newQuestions = [...formData.questions];
        newQuestions[qIndex].options[oIndex] = value;
        setFormData({ ...formData, questions: newQuestions });
    };

    const moveQuestion = (fromIndex, toIndex) => {
        if (fromIndex === null || toIndex < 0 || toIndex >= formData.questions.length || fromIndex === toIndex) return;
        const newQuestions = [...formData.questions];
        const [question] = newQuestions.splice(fromIndex, 1);
        newQuestions.splice(toIndex, 0, question);
        setFormData({ ...formData, questions: newQuestions });
        setDraggedQuestionIndex(null);
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setLoading(true);

        try {
            // Prepare questions for backend (convert index to text)
            const preparedQuestions = formData.questions.map(({ _draftKey, ...q }) => ({
                ...q,
                maxScore: q.questionType === 'dropdown' ? 0 : q.maxScore,
                correctOption: q.questionType === 'mcq' ? q.options[q.correctOptionIndex] : undefined
            }));

            const submissionData = {
                ...formData,
                questions: preparedQuestions
            };

            if (isEditing) {
                await api.put(`/exams/${id}`, submissionData);
                toast.success('Exam updated successfully');
            } else {
                await api.post('/exams', submissionData);
                toast.success('Exam created successfully');
            }
            navigate('/exams');
        } catch (error) {
            let msg = error.response?.data?.message || 'Error saving exam';
            if (msg.includes('Cast to ObjectId failed') || msg.includes('BSONError')) {
                msg = 'Invalid data provided. Please check the classroom or other selected options.';
            } else if (msg.toLowerCase().includes('validation failed')) {
                msg = 'Some required fields are missing or invalid.';
            }
            toast.error(msg);
        } finally {
            setLoading(false);
        }
    };

    if (loading && isEditing) {
        return <Layout><div className="flex items-center justify-center min-h-[60vh]"><div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div></div></Layout>;
    }

    return (
        <Layout>
            <div className="max-w-4xl mx-auto pb-20">
                <form onSubmit={handleSubmit} className="space-y-8">
                    {/* Header */}
                    <div className="flex flex-col sm:flex-row items-center justify-between bg-card/95 p-4 md:p-6 rounded-xl shadow-none border border-border sticky top--2 z-30 backdrop-blur-sm gap-4">
                        <div className="flex items-center space-x-4">
                            <button
                                type="button"
                                onClick={() => navigate('/exams')}
                                className="p-2 hover:bg-muted rounded-full transition-colors"
                                title="Go Back"
                            >
                                <ArrowLeft className="w-5 h-5 text-muted-foreground" />
                            </button>
                            <h1 className="text-lg md:text-2xl font-semibold text-foreground">
                                {isEditing ? 'Edit Exam' : 'Create Exam'}
                            </h1>
                        </div>
                        <div className="flex items-center space-x-3">
                            {isEditing && (
                                <button
                                    type="button"
                                    onClick={() => window.open(`/exam-center/${formData.linkToken}?preview=true`, '_blank')}
                                    className="flex items-center gap-2 px-3 sm:px-4 py-2.5 bg-muted text-muted-foreground rounded-xl text-xs font-semibold tracking-wider hover:bg-muted/80 transition-all border border-border active:scale-95"
                                    title="View Live Exam"
                                >
                                    <Eye className="w-4 h-4" />
                                    <span className="hidden sm:inline">Preview</span>
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={() => setShowAIPanel(true)}
                                className="flex items-center gap-2 px-3 sm:px-4 py-2.5 bg-primary text-white rounded-xl text-xs font-semibold tracking-wider hover:opacity-90 transition-all shadow-none  dark:shadow-none active:scale-95"
                                title="AI Generation"
                            >
                                <Sparkles className="w-4 h-4" />
                                <span className="hidden sm:inline">AI Generate</span>
                            </button>
                            <div className="hidden md:flex items-center bg-muted rounded-xl px-4 py-2 border border-border">
                                <span className="text-sm font-semibold text-muted-foreground mr-3">Status:</span>
                                <button
                                    type="button"
                                    onClick={() => setFormData({ ...formData, isPublished: !formData.isPublished })}
                                    className={`px-3 py-1 rounded-xl text-xs font-semibold tracking-wide transition-all ${formData.isPublished
                                        ? 'bg-emerald-500/20 text-emerald-500 shadow-none ring-1 ring-emerald-500/30'
                                        : 'bg-muted-foreground/20 text-muted-foreground'
                                        }`}
                                >
                                    {formData.isPublished ? 'Published' : 'Draft'}
                                </button>
                            </div>
                             <button
                                type="submit"
                                disabled={loading}
                                className="flex items-center space-x-2 px-4 sm:px-6 py-2.5 bg-primary text-white rounded-xl font-semibold tracking-wide text-xs hover:bg-primary/90 transition-all shadow-none  disabled:opacity-50"
                                title={isEditing ? 'Update Exam' : 'Create Exam'}
                            >
                                {loading ? <div className="animate-spin w-5 h-5 border-2 border-white border-t-transparent rounded-full" /> : <Save className="w-5 h-5" />}
                                <span className="hidden sm:inline">{isEditing ? 'Update' : 'Create'}</span>
                            </button>
                        </div>
                    </div>

                    {/* General Settings Section */}
                    <div className="bg-card rounded-xl shadow-none border border-border overflow-hidden">
                        <div className="bg-muted px-8 py-4 border-b border-border flex items-center space-x-2">
                            <LayoutIcon className="w-4 h-4 text-primary" />
                            <h2 className="text-xs font-semibold text-muted-foreground tracking-wide">Exam Configuration</h2>
                        </div>
                        <div className="p-8 space-y-6">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                <div className="space-y-2">
                                    <label className="text-xs font-semibold tracking-wide text-muted-foreground flex items-center">
                                        Exam Title <span className="text-rose-500 ml-1 mr-1">*</span>
                                        <FormFieldHelp content="Provide a clear, identifying name for this examination." />
                                    </label>
                                    <input
                                        type="text"
                                        required
                                        value={formData.title}
                                        onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                                        placeholder="e.g., Mid-Term Mathematics Assessment"
                                        className="w-full px-5 py-4 bg-muted border-none rounded-xl focus:ring-2 focus:ring-primary transition-all text-foreground font-semibold placeholder:text-muted-foreground/30"
                                    />
                                </div>
                                <div className="space-y-2">
                                    <label className="text-xs font-semibold tracking-wide text-muted-foreground flex items-center">
                                        Duration (Minutes) <span className="text-rose-500 ml-1 mr-1">*</span>
                                        <FormFieldHelp content="The timer will start as soon as a student begins the exam." />
                                    </label>
                                    <div className="relative">
                                        <Clock className="absolute left-4 top-1/2 transform -translate-y-1/2 text-muted-foreground/40 w-5 h-5" />
                                        <input
                                            type="number"
                                            required
                                            min="1"
                                            value={formData.duration}
                                            onChange={(e) => setFormData({ ...formData, duration: parseInt(e.target.value) })}
                                            className="w-full pl-12 pr-4 py-4 bg-muted border-none rounded-xl focus:ring-2 focus:ring-primary transition-all font-semibold text-foreground"
                                        />
                                    </div>
                                </div>
                            </div>

                            <div className="space-y-2">
                                <label className="text-xs font-semibold tracking-wide text-muted-foreground">Description</label>
                                <textarea
                                    value={formData.description}
                                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                                    placeholder="Provide instructions for the candidates..."
                                    rows="3"
                                    className="w-full px-5 py-4 bg-muted border-none rounded-xl focus:ring-2 focus:ring-primary transition-all text-foreground font-medium leading-relaxed placeholder:text-muted-foreground/30"
                                />
                            </div>

                            <div className="pt-4 grid grid-cols-1 md:grid-cols-2 gap-8">
                                <div className="space-y-3">
                                    <label className="text-xs font-semibold tracking-wide text-muted-foreground flex items-center">
                                        Class Association (Optional)
                                        <FormFieldHelp content="Linking to a class helps organize results and filter access modes." />
                                    </label>
                                    <select
                                        value={formData.classId || ''}
                                        onChange={(e) => setFormData({ ...formData, classId: e.target.value })}
                                        className="w-full px-5 py-4 bg-muted border-none rounded-xl focus:ring-2 focus:ring-primary transition-all text-foreground font-semibold appearance-none cursor-pointer"
                                    >
                                        <option value="">Standalone Exam</option>
                                        {classrooms.map(cls => (
                                            <option key={cls._id} value={cls._id}>{cls.name}</option>
                                        ))}
                                    </select>
                                    <p className="text-xs text-muted-foreground/60 font-medium">
                                        {formData.classId ? '"Registered" mode will restrict access to enrolled students only.' : 'Standalone exams in "Registered" mode are open to any LMS user.'}
                                    </p>
                                </div>
                                <div className="space-y-3">
                                    <label className="text-xs font-semibold tracking-wide text-muted-foreground flex items-center">
                                        Due Date (Optional)
                                        <FormFieldHelp content="After this date, students will no longer be able to start the exam." />
                                    </label>
                                    <input
                                        type="datetime-local"
                                        value={formData.dueDate ? new Date(formData.dueDate).toISOString().slice(0, 16) : ''}
                                        onClick={(e) => e.target.showPicker && e.target.showPicker()}
                                        onChange={(e) => setFormData({ ...formData, dueDate: e.target.value })}
                                        className="w-full px-5 py-4 bg-muted border-none rounded-xl focus:ring-2 focus:ring-primary transition-all text-foreground font-semibold cursor-pointer"
                                    />
                                    <p className="text-xs text-muted-foreground/40 font-medium">Leave empty for no deadline.</p>
                                </div>
                            </div>

                            <div className="pt-4 flex flex-col md:flex-row gap-6">
                                <div className="flex-1 space-y-3">
                                    <label className="text-xs font-semibold tracking-wide text-muted-foreground flex items-center">
                                        Access Control
                                        <FormFieldHelp content="Authenticated: Restricted to LMS users. Public: Sharable with anyone in the world." />
                                    </label>
                                    <div className="flex space-x-4">
                                        <button
                                            type="button"
                                            onClick={() => setFormData({ ...formData, accessMode: 'registered' })}
                                            className={`flex-1 flex items-center justify-center p-4 rounded-xl border-2 transition-all ${formData.accessMode === 'registered'
                                                ? 'border-primary bg-primary/10 text-primary shadow-none'
                                                : 'border-border bg-muted text-muted-foreground/40 hover:border-border/80'
                                                }`}
                                        >
                                            <Lock className="w-5 h-5 mr-3" />
                                            <div className="text-left">
                                                <div className="text-sm font-semibold">Authenticated</div>
                                                <div className="text-xs font-semibold opacity-60">LMS Users</div>
                                            </div>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setFormData({ ...formData, accessMode: 'open' })}
                                            className={`flex-1 flex items-center justify-center p-4 rounded-xl border-2 transition-all ${formData.accessMode === 'open'
                                                ? 'border-primary bg-primary/10 text-primary shadow-none'
                                                : 'border-border bg-muted text-muted-foreground/40 hover:border-border/80'
                                                }`}
                                        >
                                            <Globe className="w-5 h-5 mr-3" />
                                            <div className="text-left">
                                                <div className="text-sm font-semibold">Public Link</div>
                                                <div className="text-xs font-semibold opacity-60">Open to World</div>
                                            </div>
                                        </button>
                                    </div>
                                </div>

                                <div className="flex-1 space-y-3">
                                    <label className="text-xs font-semibold tracking-wide text-muted-foreground flex items-center">
                                        Result Publish Time (Optional)
                                        <FormFieldHelp content="Students will only see their scores and correct answers after this specified time." />
                                    </label>
                                    <input
                                        type="datetime-local"
                                        value={formData.resultPublishTime ? new Date(formData.resultPublishTime).toISOString().slice(0, 16) : ''}
                                        onClick={(e) => e.target.showPicker && e.target.showPicker()}
                                        onChange={(e) => setFormData({ ...formData, resultPublishTime: e.target.value })}
                                        className="w-full px-5 py-4 bg-muted border-none rounded-xl focus:ring-2 focus:ring-primary transition-all text-foreground font-semibold cursor-pointer"
                                    />
                                    <p className="text-xs text-muted-foreground/40 font-medium">Leave empty to show results immediately.</p>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Questions Section */}
                    <div className="space-y-6">
                        <div className="flex items-center justify-between px-4">
                            <h3 className="text-xl font-semibold text-foreground tracking-tight flex items-center">
                                <HelpCircle className="w-6 h-6 mr-3 text-primary" />
                                Examination Questions
                            </h3>
                            <div className="bg-primary/10 text-primary px-4 py-1.5 rounded-full text-xs font-semibold tracking-wide shadow-none">
                                {formData.questions.length} Items
                            </div>
                        </div>

                        {formData.questions.map((q, qIndex) => (
                            <div
                                key={q._id || q._draftKey || `question-${qIndex}`}
                                onDragOver={(event) => event.preventDefault()}
                                onDrop={(event) => {
                                    event.preventDefault();
                                    const transferredIndex = event.dataTransfer.getData('text/plain');
                                    const fromIndex = transferredIndex === '' ? draggedQuestionIndex : Number(transferredIndex);
                                    moveQuestion(Number.isInteger(fromIndex) ? fromIndex : draggedQuestionIndex, qIndex);
                                }}
                                className={`bg-card rounded-xl shadow-none border border-border overflow-hidden transform transition-all hover:shadow-none ${draggedQuestionIndex === qIndex ? 'opacity-50' : ''}`}
                            >
                                <div className="bg-muted px-8 py-4 border-b border-border flex items-center justify-between">
                                    <div className="flex items-center space-x-3">
                                        <button
                                            type="button"
                                            draggable
                                            onDragStart={(event) => {
                                                event.dataTransfer.effectAllowed = 'move';
                                                event.dataTransfer.setData('text/plain', String(qIndex));
                                                setDraggedQuestionIndex(qIndex);
                                            }}
                                            onDragEnd={() => setDraggedQuestionIndex(null)}
                                            className="cursor-grab touch-none text-muted-foreground hover:text-primary active:cursor-grabbing"
                                            aria-label={`Drag question ${qIndex + 1} to reorder`}
                                            title="Drag to reorder"
                                        >
                                            <GripVertical className="w-5 h-5" />
                                        </button>
                                        <span className="w-8 h-8 rounded-full bg-primary text-white flex items-center justify-center font-semibold text-xs shadow-none">
                                            {qIndex + 1}
                                        </span>
                                        <h4 className="text-xs font-semibold tracking-wide text-muted-foreground/60">Question Item</h4>
                                    </div>
                                    <div className="flex items-center">
                                        <button
                                            type="button"
                                            onClick={() => moveQuestion(qIndex, qIndex - 1)}
                                            disabled={qIndex === 0}
                                            className="p-2 text-muted-foreground hover:text-primary disabled:opacity-30"
                                            aria-label={`Move question ${qIndex + 1} up`}
                                        >
                                            <ArrowUp className="w-4 h-4" />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => moveQuestion(qIndex, qIndex + 1)}
                                            disabled={qIndex === formData.questions.length - 1}
                                            className="p-2 text-muted-foreground hover:text-primary disabled:opacity-30"
                                            aria-label={`Move question ${qIndex + 1} down`}
                                        >
                                            <ArrowDown className="w-4 h-4" />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => removeQuestion(qIndex)}
                                            className="p-2 text-rose-500/60 hover:bg-danger/10 hover:text-rose-500 rounded-xl transition-all"
                                            aria-label={`Remove question ${qIndex + 1}`}
                                        >
                                            <Trash2 className="w-5 h-5" />
                                        </button>
                                    </div>
                                </div>

                                <div className="p-8 space-y-6">
                                    <div className="space-y-4">
                                        <div className="flex flex-col md:flex-row md:items-center gap-6">
                                            <div className="flex-1 space-y-2">
                                                <label className="text-xs font-semibold tracking-wide text-muted-foreground">Question Statement</label>
                                                <MarkdownEditor
                                                    required
                                                    rows={4}
                                                    value={q.questionText}
                                                    onChange={(value) => handleQuestionChange(qIndex, 'questionText', value)}
                                                    placeholder="Write the question and format it with the toolbar."
                                                    className="bg-muted"
                                                />
                                            </div>
                                            <div className="w-full md:w-32 space-y-2">
                                                <label className="text-xs font-semibold tracking-wide text-muted-foreground flex items-center">
                                                    Score
                                                    <FormFieldHelp content="Points awarded for a fully correct answer." />
                                                </label>
                                                <input
                                                    type="number"
                                                    min="0"
                                                    value={q.questionType === 'dropdown' ? 0 : q.maxScore}
                                                    disabled={q.questionType === 'dropdown'}
                                                    onChange={(e) => handleQuestionChange(qIndex, 'maxScore', parseInt(e.target.value) || 0)}
                                                    className="w-full px-4 py-2 bg-muted border-none rounded-xl focus:ring-2 focus:ring-primary font-semibold text-center text-foreground"
                                                />
                                            </div>
                                            <div className="w-full md:w-48 space-y-2">
                                                <label className="text-xs font-semibold tracking-wide text-muted-foreground flex items-center">
                                                    Type
                                                    <FormFieldHelp content="MCQ items are auto-graded, theory items are manually graded, and dropdown items collect unscored candidate information." />
                                                </label>
                                                <select
                                                    value={q.questionType}
                                                    onChange={(e) => {
                                                        const questionType = e.target.value;
                                                        const updatedQuestions = [...formData.questions];
                                                        const dropdownOptions = q.options.filter(option => option.trim());
                                                        const dropdownOptionsWithMinimum = [
                                                            ...dropdownOptions,
                                                            ...Array(Math.max(0, 2 - dropdownOptions.length)).fill('')
                                                        ];
                                                        updatedQuestions[qIndex] = {
                                                            ...updatedQuestions[qIndex],
                                                            questionType,
                                                            maxScore: questionType === 'dropdown' ? 0 : (q.maxScore || 1),
                                                            options: questionType === 'dropdown'
                                                                ? dropdownOptionsWithMinimum
                                                                : q.options
                                                        };
                                                        setFormData({ ...formData, questions: updatedQuestions });
                                                    }}
                                                    className="w-full px-4 py-2 bg-muted border-none rounded-xl focus:ring-2 focus:ring-primary font-semibold text-foreground appearance-none cursor-pointer"
                                                >
                                                    <option value="mcq">Multiple Choice</option>
                                                    <option value="theory">Theory/Essay</option>
                                                    <option value="dropdown">Dropdown (Unscored candidate info)</option>
                                                </select>
                                            </div>
                                        </div>

                                        {q.questionType === 'mcq' || q.questionType === 'dropdown' ? (
                                            <div className="space-y-4 pt-4">
                                                <label className="text-xs font-semibold tracking-wide text-muted-foreground block mb-4">
                                                    {q.questionType === 'dropdown' ? 'Dropdown Choices (Candidate information; not included in the grade)' : 'Answer Options (Select the correct one)'}
                                                </label>
                                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                                    {q.options.map((opt, oIndex) => (
                                                        <React.Fragment key={oIndex}>
                                                            <div
                                                                className={`flex items-center p-3 rounded-xl transition-all border-2 ${q.questionType === 'mcq' && q.correctOptionIndex === oIndex
                                                                    ? 'border-emerald-500/50 bg-emerald-500/10 shadow-none'
                                                                    : 'border-muted bg-muted focus-within:bg-card focus-within:border-primary/30'
                                                                    }`}
                                                            >
                                                                {q.questionType === 'mcq' && (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => handleQuestionChange(qIndex, 'correctOptionIndex', oIndex)}
                                                                        className={`w-6 h-6 rounded-full flex items-center justify-center transition-all ${q.correctOptionIndex === oIndex
                                                                            ? 'bg-success text-white shadow-none'
                                                                            : 'bg-muted border-2 border-border text-transparent'
                                                                            }`}
                                                                        aria-label={`Set option ${oIndex + 1} as correct`}
                                                                    >
                                                                        <CheckCircle2 className="w-4 h-4" />
                                                                    </button>
                                                                )}
                                                                <input
                                                                    type="text"
                                                                    required
                                                                    placeholder={`Option ${oIndex + 1}`}
                                                                    value={opt}
                                                                    onChange={(e) => handleOptionChange(qIndex, oIndex, e.target.value)}
                                                                    className="ml-4 flex-1 bg-transparent border-none outline-none font-semibold text-foreground focus:ring-0 placeholder:text-muted-foreground/20"
                                                                />
                                                                {q.questionType === 'dropdown' && q.options.length > 2 && (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => handleQuestionChange(qIndex, 'options', q.options.filter((_, index) => index !== oIndex))}
                                                                        className="ml-2 text-muted-foreground hover:text-rose-500"
                                                                        aria-label={`Remove dropdown choice ${oIndex + 1}`}
                                                                    >
                                                                        <X className="w-4 h-4" />
                                                                    </button>
                                                                )}
                                                            </div>
                                                            {opt?.match(/\\\(|\\\[|\$\$/) && (
                                                                <div className="mt-1 ml-10 p-2 bg-emerald-500/5 rounded-xl border border-emerald-500/10 text-xs">
                                                                    <MathText text={opt} />
                                                                </div>
                                                            )}
                                                        </React.Fragment>
                                                    ))}
                                                </div>
                                                {q.questionType === 'dropdown' && (
                                                    <button
                                                        type="button"
                                                        onClick={() => handleQuestionChange(qIndex, 'options', [...q.options, ''])}
                                                        className="inline-flex items-center gap-2 text-sm font-semibold text-primary hover:underline"
                                                    >
                                                        <Plus className="w-4 h-4" /> Add dropdown choice
                                                    </button>
                                                )}
                                            </div>
                                        ) : (
                                            <div className="pt-4 p-6 bg-primary/5 rounded-xl border-2 border-dashed border-primary/20">
                                                <p className="text-sm font-semibold text-primary flex items-center">
                                                    <AlertCircle className="w-4 h-4 mr-2" />
                                                    Theory questions require manual grading by the teacher.
                                                </p>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>
                        ))}

                        <button
                            type="button"
                            onClick={addQuestion}
                            className="w-full py-8 border-2 border-dashed border-border rounded-xl text-muted-foreground/40 hover:border-primary/50 hover:text-primary hover:bg-primary/5 transition-all flex flex-col items-center justify-center group"
                        >
                            <div className="bg-card p-4 rounded-xl shadow-none mb-4 group-hover:shadow-none transition-all border border-border">
                                <Plus className="w-8 h-8" />
                            </div>
                            <span className="font-semibold tracking-wide text-xs md:text-xs text-center">Add Question</span>
                        </button>
                    </div>
                </form>
            </div>

            <AIAssistantPanel
                isOpen={showAIPanel}
                onClose={() => setShowAIPanel(false)}
                allowedModes={['exam', 'powerpoint']}
                defaultMode="exam"
                prefill={{
                    className: classrooms.find(c => c._id === formData.classId)?.name || '',
                    topicName: formData.title || '',
                    teacherHint: formData.description || '',
                    duration: formData.duration || 60,
                    questionCount: formData.questions.length || 5
                }}
                onApplyExam={(data) => {
                    setFormData(prev => ({
                        ...prev,
                        title: data.title || prev.title,
                        description: data.description || prev.description,
                        duration: data.duration || prev.duration,
                        questions: (data.questions || []).map(q => ({
                            _draftKey: createDraftQuestionKey(),
                            questionText: q.questionText || '',
                            questionType: q.questionType || 'mcq',
                            options: Array.isArray(q.options) && (q.questionType === 'dropdown' ? q.options.length >= 2 : q.options.length >= 4)
                                ? q.options
                                : (q.questionType === 'theory' ? [] : ['', '', '', '']),
                            correctOptionIndex: typeof q.correctOptionIndex === 'number' ? q.correctOptionIndex : 0,
                            maxScore: q.questionType === 'dropdown' ? 0 : (q.maxScore || 1),
                        })),
                    }));
                    setShowAIPanel(false);
                }}
            />
        </Layout>
    );
};

export default ExamCreator;
