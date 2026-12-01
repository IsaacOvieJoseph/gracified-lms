import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import {
    Timer,
    Send,
    ChevronRight,
    ChevronLeft,
    ChevronDown,
    ChevronUp,
    AlertCircle,
    CheckCircle2,
    Layout,
    Clock,
    User,
    Mail,
    Play,
    LogOut,
    CheckCircle,
    XCircle,
    HelpCircle,
    ShieldCheck,
    Zap,
    Monitor,
    Info,
    ListChecks,
    Wifi
} from 'lucide-react';
import api from '../utils/api';
import { useAuth } from '../context/AuthContext';
import ConfirmationModal from '../components/ConfirmationModal';
import gracifiedLogo from '../assets/logo.jpg';
import MathText from '../components/MathText';
import Markdown from '../components/Markdown';

const ExamCenter = () => {
    const { token } = useParams();
    const navigate = useNavigate();
    const location = useLocation();
    const isPreview = new URLSearchParams(location.search).get('preview') === 'true';
    const { user } = useAuth();

    const [exam, setExam] = useState(null);
    const [loading, setLoading] = useState(true);
    const [started, setStarted] = useState(false);
    const [submissionId, setSubmissionId] = useState(null);
    const [questions, setQuestions] = useState([]);
    const [answers, setAnswers] = useState({});
    const [timeLeft, setTimeLeft] = useState(0);
    const [finished, setFinished] = useState(false);
    const [score, setScore] = useState(null);
    const [candidateInfo, setCandidateInfo] = useState({ name: '', email: '' });
    const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
    const [onPrepStep, setOnPrepStep] = useState(1);
    const getQuestionAnswerKey = (question, index) => question?._id || String(index);
    const getQuestionAnswer = (question, index, answerMap = answers) => {
        const key = getQuestionAnswerKey(question, index);
        return Object.prototype.hasOwnProperty.call(answerMap, key)
            ? answerMap[key]
            : answerMap[index];
    };

    const [submissionStatus, setSubmissionStatus] = useState(null);
    const [showAccessModal, setShowAccessModal] = useState(false);
    const [showSubmitModal, setShowSubmitModal] = useState(false);
    const [showTabSwitchWarning, setShowTabSwitchWarning] = useState(false);
    const [mobileMapExpanded, setMobileMapExpanded] = useState(false);
    const [accessError, setAccessError] = useState('');
    const timerRef = useRef(null);
    const submissionIdRef = useRef(null);
    const answersRef = useRef({});
    const tabSwitchCountRef = useRef(0);
    const submissionInFlightRef = useRef(false);
    const STORAGE_KEY = `exam_state_${token}`;

    // Sync submissionId and answers to refs to avoid stale closures in timer
    useEffect(() => {
        submissionIdRef.current = submissionId;
    }, [submissionId]);

    useEffect(() => {
        answersRef.current = answers;
    }, [answers]);

    useEffect(() => {
        fetchExamInfo();
        return () => clearInterval(timerRef.current);
    }, [token]);

    useEffect(() => {
        const handleVisibilityChange = () => {
            if (
                document.visibilityState !== 'hidden'
                || !started
                || finished
                || isPreview
                || !submissionIdRef.current
                || submissionInFlightRef.current
            ) {
                return;
            }

            tabSwitchCountRef.current += 1;
            if (tabSwitchCountRef.current === 1) {
                setShowTabSwitchWarning(true);
                return;
            }

            toast.error('You left the exam tab. Your attempt is being submitted automatically.');
            submitExam(true, 'tab-switch');
        };

        document.addEventListener('visibilitychange', handleVisibilityChange);
        return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
    }, [started, finished, isPreview]);

    // Restore persisted exam state on mount (if any)
    useEffect(() => {
        if (!exam || finished) return;
        if (typeof window === 'undefined') return;

        try {
            const stored = window.localStorage.getItem(STORAGE_KEY);
            if (!stored) return;

            const parsed = JSON.parse(stored);
            if (!parsed?.started || !parsed?.submissionId) return;
            const restoredQuestions = parsed.questions || [];
            const restoredAnswers = { ...(parsed.answers || {}) };
            restoredQuestions.forEach((question, index) => {
                if (question?._id && Object.prototype.hasOwnProperty.call(restoredAnswers, index)) {
                    restoredAnswers[question._id] = restoredAnswers[index];
                    delete restoredAnswers[index];
                }
            });

            setSubmissionId(parsed.submissionId);
            submissionIdRef.current = parsed.submissionId;
            setQuestions(restoredQuestions);
            setAnswers(restoredAnswers);
            answersRef.current = restoredAnswers;
            setCurrentQuestionIndex(parsed.currentQuestionIndex || 0);
            setCandidateInfo(parsed.candidateInfo || { name: '', email: '' });
            setStarted(true);

            const restoredTimeLeft = typeof parsed.timeLeft === 'number' ? parsed.timeLeft : exam.duration * 60;
            // Resume countdown from restored remaining time
            startTimer(restoredTimeLeft);
        } catch (err) {
            // Ignore corrupted or invalid stored state
        }
    }, [exam, finished, STORAGE_KEY]);

    // Persist exam progress and timer while in progress
    useEffect(() => {
        if (!started || finished || !exam) return;
        if (typeof window === 'undefined') return;

        try {
            const payload = {
                started: true,
                submissionId,
                answers,
                currentQuestionIndex,
                timeLeft,
                candidateInfo,
                questions,
                examId: exam._id || exam.id || null,
                token
            };
            window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
        } catch (err) {
            // Ignore storage errors (e.g., quota exceeded, private mode)
        }
    }, [answers, currentQuestionIndex, timeLeft, started, finished, submissionId, exam, candidateInfo, questions, STORAGE_KEY, token]);

    const fetchExamInfo = async () => {
        try {
            const response = await api.get(`/exams/public/${token}${isPreview ? '?preview=true' : ''}`);
            const data = response.data;
            setExam(data);
            setTimeLeft(data.duration * 60);

            if (data.resultData) {
                setScore(data.resultData.score);
                setSubmissionStatus(data.resultData.status);
                setSubmissionId(data.existingSubmissionId);
                setQuestions(data.questions);
                setFinished(true);
                // Clear any stale in-progress state if exam is already finished
                if (typeof window !== 'undefined') {
                    window.localStorage.removeItem(STORAGE_KEY);
                }
            } else if (isPreview) {
                // Bypass start screen in preview mode
                setQuestions(data.questions);
                setStarted(true);
                setTimeLeft(data.duration * 60);
                toast.success("Preview Mode: Viewing as Instructor");
            }
        } catch (error) {
            if (error.response?.status === 410) {
                setExam({ error: 'expired', title: 'Assessment Unavailable' });
            } else {
                toast.error(error.response?.data?.message || 'Failed to fetch exam');
                navigate('/dashboard');
            }
        } finally {
            setLoading(false);
        }
    };

    const startTimer = (initialSeconds) => {
        clearInterval(timerRef.current);

        if (initialSeconds <= 0) {
            setTimeLeft(0);
            submitExam(true);
            return;
        }

        setTimeLeft(initialSeconds);
        timerRef.current = setInterval(() => {
            setTimeLeft(prev => {
                if (prev <= 1) {
                    clearInterval(timerRef.current);
                    submitExam(true);
                    return 0;
                }
                return prev - 1;
            });
        }, 1000);
    };

    const submitExam = async (isAuto = false, autoSubmitReason = 'time') => {
        if (submissionInFlightRef.current || finished) return;
        if (!isAuto && !showSubmitModal) {
            setShowSubmitModal(true);
            return;
        }

        submissionInFlightRef.current = true;
        setShowSubmitModal(false);
        setLoading(true);
        clearInterval(timerRef.current);

        try {
            if (isPreview) {
                toast.success('Preview submitted successfully (simulation)');
                setFinished(true);
                setSubmissionStatus('graded');
                setScore(0);
                return;
            }
            const response = await api.post(`/exams/submissions/${submissionIdRef.current}/submit`, {
                answers: answersRef.current
            });
            setScore(response.data.score);
            setSubmissionStatus(response.data.status);
            setFinished(true);
            // Clear persisted state after successful submission
            if (typeof window !== 'undefined') {
                window.localStorage.removeItem(STORAGE_KEY);
            }
            if (isAuto && autoSubmitReason === 'tab-switch') {
                toast.error('Your exam was automatically submitted because you left the exam tab.');
            } else if (isAuto) {
                toast.error('Time expired! Your exam has been auto-submitted.');
            }
            else toast.success('Exam submitted successfully!');
        } catch (error) {
            submissionInFlightRef.current = false;
            toast.error('Failed to submit exam. Please contact support.');
        } finally {
            setLoading(false);
        }
    };

    const startExam = async () => {
        if (exam.accessMode === 'open' && !candidateInfo.name) {
            toast.error('Please enter your name to start');
            return;
        }

        try {
            setLoading(true);
            const payload = exam.accessMode === 'open' ? {
                candidateName: candidateInfo.name,
                candidateEmail: candidateInfo.email
            } : {};

            const response = await api.post(`/exams/public/${token}/start`, payload);
            setSubmissionId(response.data.submissionId);
            submissionIdRef.current = response.data.submissionId;
            setQuestions(response.data.questions);
            setStarted(true);

            // Start timer from full duration on fresh start
            startTimer(exam.duration * 60);

        } catch (error) {
            const message = error.response?.data?.message || 'Failed to start exam';
            if (error.response?.status === 403) {
                setAccessError(message);
                setShowAccessModal(true);
            } else {
                toast.error(message);
            }
        } finally {
            setLoading(false);
        }
    };

    const formatTime = (seconds) => {
        const h = Math.floor(seconds / 3600);
        const m = Math.floor((seconds % 3600) / 60);
        const s = seconds % 60;
        return `${h > 0 ? h + ':' : ''}${m < 10 ? '0' + m : m}:${s < 10 ? '0' + s : s}`;
    };

    if (loading && !started && !finished) {
        return (
            <div className="min-h-screen bg-background flex items-center justify-center">
                <div className="text-center">
                    <div className="animate-spin rounded-full h-16 w-16 border-b-4 border-primary mx-auto mb-4"></div>
                    <p className="text-muted-foreground font-semibold tracking-wide text-xs">Authenticating Secure Portal...</p>
                </div>
            </div>
        );
    }

    // --- Start Screen ---
    if (!started && !finished) {
        if (exam?.error === 'expired') {
            return (
                <div className="min-h-screen bg-background flex items-center justify-center p-6">
                    <div className="max-w-md w-full bg-card rounded-xl shadow-none p-12 text-center border border-rose-500/20">
                        <div className="bg-rose-500/10 w-24 h-24 rounded-full flex items-center justify-center mx-auto mb-8 text-rose-500 shadow-none ">
                            <AlertCircle className="w-12 h-12" />
                        </div>
                        <h2 className="text-3xl font-semibold text-foreground mb-4">Exam Expired</h2>
                        <p className="text-muted-foreground font-medium mb-8">This assessment is no longer available as the due date has passed. Please contact your instructor for help.</p>
                        <button
                            onClick={() => navigate('/dashboard')}
                            className="w-full py-4 bg-primary text-white rounded-xl font-semibold hover:bg-primary/90 transition-all shadow-none "
                        >
                            Return to Dashboard
                        </button>
                    </div>
                </div>
            );
        }

        return (
            <div className="min-h-screen bg-[#020617] relative overflow-hidden flex items-stretch md:items-center md:justify-center p-0 md:p-8 font-sans">
                {/* Dynamic Mesh Background - Pure Indigo/Blue */}
                <div className="absolute top-[-20%] left-[-10%] w-[70%] h-[70%] bg-primary/20 rounded-full  animate-pulse"></div>
                <div className="absolute bottom-[-20%] right-[-10%] w-[70%] h-[70%] bg-primary/10 rounded-full  animate-pulse" style={{ animationDelay: '1s' }}></div>
                <div className="absolute top-[20%] right-[-5%] w-[40%] h-[40%] bg-primary/5 rounded-full  animate-pulse" style={{ animationDelay: '2s' }}></div>

                <div className="max-w-4xl w-full grid grid-cols-1 lg:grid-cols-12 gap-0 overflow-hidden md:rounded-xl md:shadow-none relative z-10 md:border border-white/10 ">

                    {/* Left Sidebar: Briefing & Prep */}
                    <div className={`lg:col-span-5 bg-black/40 p-6 md:p-10 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-white/5 min-h-screen md:min-h-0 ${onPrepStep === 1 ? 'flex' : 'hidden lg:flex'}`}>
                        <div>
                            {/* School/Tutorial branding - top left */}
                            {exam?.logoUrl && (
                                <div className="flex items-center gap-2 md:gap-3 mb-6 md:mb-8">
                                    <img src={exam.logoUrl} alt="" className="w-10 h-10 md:w-12 md:h-12 rounded-xl object-contain flex-shrink-0 border border-white/10 bg-white/5 p-1" onError={(e) => { e.target.style.display = 'none'; }} />
                                    <div>
                                        <span className="text-sm md:text-base font-semibold text-white tracking-tight block leading-tight">{exam?.classroomName || 'Assessment'}</span>
                                        <span className="text-xs md:text-xs font-semibold text-muted-foreground/60 tracking-wide">Powered by Gracified</span>
                                    </div>
                                </div>
                            )}
                            <div className="flex items-center space-x-3 mb-6 md:mb-8">
                                <div className="p-1.5 md:p-2 bg-primary/20 rounded-xl md:rounded-xl border border-primary/30">
                                    <ShieldCheck className="w-4 h-4 md:w-5 md:h-5 text-primary" />
                                </div>
                                <span className="text-[11px] md:text-xs font-semibold text-primary tracking-[0.3em]">Authorized Entry Only</span>
                            </div>

                            <h2 className="text-xl md:text-2xl font-semibold text-white mb-6 md:mb-8 flex items-center tracking-tight">
                                <ListChecks className="w-5 h-5 md:w-6 md:h-6 mr-2 md:mr-3 text-primary" />
                                Protocol Prep
                            </h2>

                            <div className="space-y-4 md:space-y-6">
                                <div className="flex items-start space-x-3 md:space-x-4 group">
                                    <div className="w-8 h-8 md:w-10 md:h-10 rounded-xl md:rounded-xl bg-white/5 flex items-center justify-center flex-shrink-0 group-hover:bg-primary/20 transition-all border border-white/5">
                                        <Wifi className="w-4 h-4 md:w-5 md:h-5 text-muted-foreground/60 group-hover:text-primary" />
                                    </div>
                                    <div>
                                        <h4 className="text-xs md:text-sm font-semibold text-white mb-1 tracking-wide">Network Secure</h4>
                                        <p className="text-xs md:text-xs text-white/75 leading-relaxed font-medium">Ensure you have a reliable internet source before starting the session.</p>
                                    </div>
                                </div>

                                <div className="flex items-start space-x-3 md:space-x-4 group">
                                    <div className="w-8 h-8 md:w-10 md:h-10 rounded-xl md:rounded-xl bg-white/5 flex items-center justify-center flex-shrink-0 group-hover:bg-primary/20 transition-all border border-white/5">
                                        <Clock className="w-4 h-4 md:w-5 md:h-5 text-muted-foreground/60 group-hover:text-primary" />
                                    </div>
                                    <div>
                                        <h4 className="text-xs md:text-sm font-semibold text-white mb-1 tracking-wide">Timed Session</h4>
                                        <p className="text-xs md:text-xs text-white/75 leading-relaxed font-medium">The timer starts immediately. It will auto-submit when the window closes.</p>
                                    </div>
                                </div>

                                <div className="flex items-start space-x-3 md:space-x-4 group">
                                    <div className="w-8 h-8 md:w-10 md:h-10 rounded-xl md:rounded-xl bg-white/5 flex items-center justify-center flex-shrink-0 group-hover:bg-primary/20 transition-all border border-white/5">
                                        <Monitor className="w-4 h-4 md:w-5 md:h-5 text-muted-foreground/60 group-hover:text-primary" />
                                    </div>
                                    <div>
                                        <h4 className="text-xs md:text-sm font-semibold text-white mb-1 tracking-wide">Single Tab Mode</h4>
                                        <p className="text-xs md:text-xs text-white/75 leading-relaxed font-medium">Stay on this tab. Leaving it may result in your exam being automatically submitted.</p>
                                    </div>
                                </div>
                            </div>

                            {/* Mobile Proceed Button */}
                            <div className="lg:hidden mt-8">
                                <button
                                    onClick={() => setOnPrepStep(2)}
                                    className="w-full py-5 bg-primary text-white rounded-xl font-semibold text-lg shadow-none  hover:bg-primary/90 transition-all flex items-center justify-center space-x-3 active:scale-95"
                                >
                                    <span>Proceed to Portal</span>
                                    <ChevronRight className="w-5 h-5" />
                                </button>
                            </div>
                        </div>

                        <div className="mt-4 lg:mt-8 md:mt-12 pt-4 lg:pt-6 md:pt-8 border-t border-white/10 flex items-center space-x-3 grayscale opacity-70 flex-shrink-0">
                            <img src={gracifiedLogo} alt="Gracified" className="w-5 h-5 md:w-6 md:h-6 rounded-md object-cover flex-shrink-0" />
                            <div className="flex flex-col">
                                <span className="text-[11px] md:text-xs font-semibold text-white tracking-[0.3em] leading-none mb-1">Gracified LMS</span>
                                <span className="text-[7px] md:text-[11px] font-semibold text-muted-foreground leading-none">Security Deployment</span>
                            </div>
                        </div>
                    </div>

                    {/* Right Content: Main Entry */}
                    <div className={`lg:col-span-7 bg-card p-6 md:p-12 flex flex-col justify-center relative min-h-screen md:min-h-0 ${onPrepStep === 2 ? 'flex' : 'hidden lg:flex'}`}>
                        {/* Mobile Back Button */}
                        <button
                            onClick={() => setOnPrepStep(1)}
                            className="lg:hidden absolute top-6 left-6 p-2 text-muted-foreground hover:text-primary hover:bg-primary/10 rounded-full transition-all"
                        >
                            <ChevronLeft className="w-5 h-5" />
                        </button>

                        <div className="mb-6 md:mb-10">
                            <div className="flex items-center justify-between mb-2 md:mb-4">
                                <div className="flex items-center gap-2 md:gap-3">
                                    <img src={exam?.logoUrl || gracifiedLogo} alt="Institution" className="w-8 h-8 md:w-10 md:h-10 rounded-xl object-contain flex-shrink-0 border border-border" onError={(e) => { e.target.src = gracifiedLogo; }} />
                                    <div className="px-2 py-0.5 md:px-3 md:py-1 bg-primary/10 text-primary rounded-full text-[11px] md:text-xs font-semibold tracking-wide leading-none">
                                        {exam?.classroomName || 'Portal'}
                                    </div>
                                </div>
                                <div className="flex items-center space-x-1 text-muted-foreground/70">
                                    <Zap className="w-3 h-3 md:w-3.5 md:h-3.5" />
                                    <span className="text-[11px] md:text-xs font-semibold tracking-wider">Live</span>
                                </div>
                            </div>
                            <h1 className="text-2xl md:text-4xl lg:text-5xl font-semibold text-foreground mb-3 md:mb-4 tracking-tight leading-tight">
                                {exam?.title}
                            </h1>
                            <p className="text-xs md:text-sm text-muted-foreground font-medium leading-relaxed border-l-4 border-primary/30 pl-3 md:pl-4 py-0.5">
                                {exam?.description}
                            </p>
                        </div>

                        <div className="grid grid-cols-2 gap-3 md:gap-4 mb-6 md:mb-10">
                            <div className="p-4 md:p-5 bg-muted rounded-xl md:rounded-xl border border-border">
                                <div className="flex items-center text-muted-foreground/70 mb-1 md:mb-2">
                                    <Timer className="w-3 h-3 md:w-4 md:h-4 mr-1.5 md:mr-2" />
                                    <span className="text-[11px] md:text-xs font-semibold tracking-wide">Limit</span>
                                </div>
                                <div className="text-lg md:text-2xl font-semibold text-foreground leading-none">
                                    {exam?.duration} <span className="text-xs md:text-sm font-semibold text-muted-foreground/70">MINS</span>
                                </div>
                            </div>
                            <div className="p-4 md:p-5 bg-muted rounded-xl md:rounded-xl border border-border">
                                <div className="flex items-center text-muted-foreground/70 mb-1 md:mb-2">
                                    <ShieldCheck className="w-3 h-3 md:w-4 md:h-4 mr-1.5 md:mr-2" />
                                    <span className="text-[11px] md:text-xs font-semibold tracking-wide">Protocol</span>
                                </div>
                                <div className="text-lg md:text-2xl font-semibold text-foreground leading-none text-nowrap">SECURE</div>
                            </div>
                        </div>

                        {exam?.accessMode === 'open' ? (
                            <div className="space-y-3 md:space-y-4 mb-6 md:mb-8">
                                <div className="relative group">
                                    <User className="absolute left-4 md:left-5 top-1/2 transform -translate-y-1/2 text-muted-foreground/70 w-4 h-4 md:w-5 md:h-5 group-focus-within:text-primary transition-colors" />
                                    <input
                                        type="text"
                                        placeholder="Full Name"
                                        value={candidateInfo.name}
                                        onChange={(e) => setCandidateInfo({ ...candidateInfo, name: e.target.value })}
                                        className="w-full pl-12 md:pl-14 pr-6 py-4 md:py-5 bg-muted border-2 border-transparent focus:border-primary focus:bg-card rounded-xl md:rounded-xl transition-all outline-none font-semibold text-sm md:text-base text-foreground placeholder:text-muted-foreground/60"
                                    />
                                </div>
                                <div className="relative group">
                                    <Mail className="absolute left-4 md:left-5 top-1/2 transform -translate-y-1/2 text-muted-foreground/70 w-4 h-4 md:w-5 md:h-5 group-focus-within:text-primary transition-colors" />
                                    <input
                                        type="email"
                                        placeholder="Email Address (Optional)"
                                        value={candidateInfo.email}
                                        onChange={(e) => setCandidateInfo({ ...candidateInfo, email: e.target.value })}
                                        className="w-full pl-12 md:pl-14 pr-6 py-4 md:py-5 bg-muted border-2 border-transparent focus:border-primary focus:bg-card rounded-xl md:rounded-xl transition-all outline-none font-semibold text-sm md:text-base text-foreground placeholder:text-muted-foreground/60"
                                    />
                                </div>
                            </div>
                        ) : (
                            <div className={`rounded-xl md:rounded-xl p-4 md:p-6 mb-6 md:mb-8 border-2 flex items-start ${user && !exam?.isEnrolled && exam?.accessMode === 'registered' ? 'bg-rose-500/10 border-rose-500/20 text-rose-500' : 'bg-primary/10 border-primary/20 text-primary'}`}>
                                <AlertCircle className="w-5 h-5 md:w-6 md:h-6 mr-3 md:mr-4 flex-shrink-0 mt-0.5" />
                                <div>
                                    <h4 className="font-semibold text-xs md:text-xs tracking-wider mb-0.5 md:mb-1">
                                        {user && !exam?.isEnrolled && exam?.accessMode === 'registered' ? 'Unauthorized' : 'Verified Entry'}
                                    </h4>
                                    <p className="text-xs md:text-xs font-semibold leading-tight opacity-90">
                                        {user ? (
                                            exam?.isEnrolled ? (
                                                <>Logged in as <strong className="text-foreground underline decoration-primary/30">{user.name}</strong>.</>
                                            ) : (
                                                <>Enrollment check failed for this classroom roster.</>
                                            )
                                        ) : (
                                            <>Authentication required to proceed.</>
                                        )}
                                    </p>
                                </div>
                            </div>
                        )}

                        {exam?.accessMode === 'registered' && !user ? (
                            <button
                                onClick={() => navigate(`/login?redirect=${encodeURIComponent(window.location.pathname)}`)}
                                className="w-full py-4 md:py-6 bg-foreground text-background rounded-xl md:rounded-xl font-semibold md:text-xl hover:opacity-90 transition-all shadow-none flex items-center justify-center space-x-3 md:space-x-4"
                            >
                                <LogOut className="w-5 h-5 md:w-6 md:h-6 rotate-180" />
                                <span>Sign In to Begin</span>
                            </button>
                        ) : (
                            <button
                                onClick={startExam}
                                disabled={exam?.accessMode === 'registered' && user && !exam?.isEnrolled}
                                className={`w-full py-4 md:py-6 text-white rounded-xl md:rounded-xl font-semibold text-lg md:text-2xl transition-all shadow-none flex items-center justify-center space-x-2 md:space-x-4 ${exam?.accessMode === 'registered' && user && !exam?.isEnrolled
                                    ? 'bg-muted cursor-not-allowed shadow-none text-muted-foreground/30'
                                    : 'bg-primary hover:bg-primary/90  transform active:scale-[0.98]'
                                    }`}
                            >
                                <span>{exam?.submissionStatus === 'in-progress' ? 'Resume Session' : 'Begin Assessment'}</span>
                                {!(exam?.accessMode === 'registered' && user && !exam?.isEnrolled) && <Play className="w-5 h-5 md:w-8 md:h-8 fill-current" />}
                            </button>
                        )}

                        <p className="text-center text-[11px] md:text-xs font-semibold text-muted-foreground/70 mt-4 md:mt-6 tracking-[0.2em]">
                            Session Encrypted & Secure
                        </p>
                    </div>
                </div>
            </div>
        );
    }

    // --- Final/Result Screen ---
    if (finished) {
        const totalPossible = questions.reduce((acc, q) => acc + (q.questionType === 'dropdown' ? 0 : (q.maxScore || 1)), 0);
        const hasTheory = questions.some(question => question.questionType === 'theory');
        const resultsHidden = hasTheory
            ? !exam?.resultsPublished || submissionStatus !== 'graded'
            : !(exam?.resultsPublished || !exam?.resultPublishTime || new Date(exam.resultPublishTime) <= new Date());

        return (
            <div className="min-h-screen bg-background flex items-center justify-center p-4 md:p-6 overflow-y-auto">
                <div className="max-w-3xl w-full bg-card rounded-xl md:rounded-xl shadow-none p-6 md:p-12 text-center my-10 border border-border">
                    <img src={exam?.logoUrl || gracifiedLogo} alt="Institution" className="w-14 h-14 md:w-16 md:h-16 rounded-xl object-contain mx-auto mb-4 border border-border bg-white" onError={(e) => { e.target.src = gracifiedLogo; }} />
                    <div className="bg-emerald-500/10 w-20 h-20 md:w-24 md:h-24 rounded-full flex items-center justify-center mx-auto mb-6 md:mb-8 text-emerald-500 shadow-none ">
                        <CheckCircle2 className="w-10 h-10 md:w-12 md:h-12" />
                    </div>
                    <h2 className="text-3xl md:text-4xl font-semibold text-foreground mb-2">
                        {resultsHidden ? 'Submission Received' : 'Assessment Complete'}
                    </h2>
                    <p className="text-muted-foreground font-medium mb-8 md:mb-10 text-sm md:text-base">
                        Your assessment has been successfully processed and stored in our secure database.
                    </p>

                    <div className="bg-primary/5 rounded-xl md:rounded-xl p-6 md:p-8 mb-8 md:mb-10 border-2 border-primary/10">
                        <span className="text-xs md:text-xs font-semibold text-primary/60 tracking-wide block mb-2 text-nowrap">Performance Summary</span>
                        {!resultsHidden ? (
                            totalPossible > 0 ? (
                                <>
                                <div className="text-5xl md:text-6xl font-semibold text-primary">
                                    {Math.round((score / totalPossible) * 100)}%
                                </div>
                                <p className="text-xs md:text-sm font-semibold text-primary/60 mt-4 tracking-tight">
                                    {score} / {totalPossible} Points Earned
                                </p>
                                </>
                            ) : (
                                <p className="py-4 text-sm font-semibold text-muted-foreground">
                                    Candidate information responses have been recorded. This assessment has no scored questions.
                                </p>
                            )
                        ) : (
                            <div className="py-4 md:py-6">
                                <div className="text-xl md:text-2xl font-semibold text-primary mb-2 tracking-tight">Result Restricted</div>
                                <p className="text-xs md:text-xs font-semibold text-muted-foreground/60 tracking-wide leading-relaxed">
                                    {hasTheory
                                        ? submissionStatus !== 'graded'
                                            ? 'Manual grading is in progress. Please check back later.'
                                            : 'Your result is ready and will be available after the examiner publishes results.'
                                        : `Results will be released on ${new Date(exam.resultPublishTime).toLocaleString()}`}
                                </p>
                            </div>
                        )}
                    </div>

                    {/* Breakdown Section */}
                    {!resultsHidden && exam?.resultData?.answers && (
                        <div className="mt-12 text-left space-y-8">
                            <h3 className="text-2xl font-semibold text-foreground border-b-2 border-border pb-4 tracking-tight">Detailed Breakdown</h3>
                            {exam.resultData.overallFeedback && (
                                <div className="rounded-xl border border-primary/20 bg-primary/5 p-5">
                                    <h4 className="text-xs font-semibold uppercase tracking-wide text-primary">Overall examiner comment</h4>
                                    <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-foreground">{exam.resultData.overallFeedback}</p>
                                </div>
                            )}
                            <div className="space-y-6">
                                {questions.map((q, idx) => {
                                    const studentAns = exam.resultData.answers.find(a =>
                                        (q._id && a.questionId === q._id) || (!a.questionId && a.questionIndex === idx)
                                    );
                                    const isCorrect = q.questionType === 'mcq' && studentAns?.answer === q.correctOption;
                                    const isInformational = q.questionType === 'dropdown';

                                    return (
                                        <div key={idx} className="bg-muted rounded-xl p-6 border border-border transition-all hover:bg-muted hover:shadow-none">
                                            <div className="flex items-start justify-between gap-4 mb-4">
                                                <div className="flex-1">
                                                    <span className="text-xs font-semibold text-primary tracking-wide block mb-1">Question {idx + 1}</span>
                                                    <div className="font-semibold text-foreground text-lg leading-snug"><Markdown>{q.questionText}</Markdown></div>
                                                </div>
                                                {isInformational ? (
                                                    <span className="flex-shrink-0 px-3 py-1 rounded-full bg-primary/10 text-primary text-xs font-semibold">Information only</span>
                                                ) : (
                                                    <div className={`flex-shrink-0 px-3 py-1 rounded-full flex items-center space-x-2 ${isCorrect ? 'bg-emerald-500/10 text-emerald-500' : 'bg-rose-500/10 text-rose-500'}`}>
                                                        {isCorrect ? <CheckCircle className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
                                                        <span className="text-xs font-semibold text-nowrap tracking-wide">{studentAns?.score} / {q.maxScore || 1} Pts</span>
                                                    </div>
                                                )}
                                            </div>

                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                                <div className="p-4 rounded-xl bg-card border border-border">
                                                    <span className="text-[11px] font-semibold text-muted-foreground/40 tracking-wide block mb-1">Your Response</span>
                                                    <p className="font-semibold text-foreground text-sm"><MathText text={studentAns?.answer || 'No response provided'} /></p>
                                                </div>
                                                {q.questionType === 'mcq' && (
                                                    <div className="p-4 rounded-xl bg-emerald-500/5 border border-emerald-500/10">
                                                        <span className="text-[11px] font-semibold text-emerald-500 tracking-wide block mb-1">Correct Answer</span>
                                                        <p className="font-semibold text-emerald-500 text-sm"><MathText text={q.correctOption} /></p>
                                                    </div>
                                                )}
                                            </div>
                                            {studentAns?.feedback && (
                                                <div className="mt-4 rounded-xl border border-primary/20 bg-primary/5 p-4">
                                                    <span className="block text-[11px] font-semibold tracking-wide text-primary">Examiner feedback</span>
                                                    <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-foreground">{studentAns.feedback}</p>
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                    <button
                        onClick={() => navigate('/dashboard')}
                        className="mt-10 w-full py-4 md:py-5 bg-foreground text-background rounded-xl font-semibold text-base md:text-lg hover:opacity-90 transition-all flex items-center justify-center space-x-2 shadow-none"
                    >
                        <LogOut className="w-4 h-4 md:w-5 md:h-5 rotate-180" />
                        <span>Return to Dashboard</span>
                    </button>
                </div>
            </div>
        );
    }

    // --- Active Exam View ---
    const currentQuestion = questions[currentQuestionIndex];

    return (
        <div className="min-h-screen bg-background flex flex-col font-sans">
            {/* Dynamic Header */}
            <header className="bg-card px-4 md:px-8 py-2 md:py-4 shadow-none border-b border-border sticky top-0 z-50 flex items-center justify-between">
                <div className="flex items-center space-x-4 md:space-x-8">
                    <div className="flex items-center space-x-2 md:space-x-3">
                        <img src={exam?.logoUrl || gracifiedLogo} alt="Institution" className="w-9 h-9 md:w-10 md:h-10 rounded-xl object-contain flex-shrink-0 border border-border" onError={(e) => { e.target.src = gracifiedLogo; }} />
                        <div className="hidden sm:block">
                            <h2 className="text-sm md:text-base font-semibold text-foreground leading-none truncate max-w-[150px] md:max-w-xs tracking-tight">{exam?.title}</h2>
                        </div>
                    </div>

                    <div className="h-6 md:h-8 w-px bg-border hidden sm:block"></div>

                    <div className="flex items-center">
                        <div className="flex flex-col items-center">
                            <span className="text-[11px] font-semibold text-muted-foreground/40 tracking-wide leading-none mb-1 text-nowrap">Time Remaining</span>
                            <div className={`text-sm md:text-xl font-semibold font-mono leading-none transition-colors ${timeLeft < 120 ? 'text-rose-500 animate-pulse' : 'text-foreground'}`}>
                                {formatTime(timeLeft)}
                            </div>
                        </div>
                    </div>
                </div>

                <button
                    onClick={() => submitExam()}
                    className="flex items-center space-x-1.5 md:space-x-2 px-4 md:px-6 py-2 md:py-2.5 bg-danger text-white rounded-xl font-semibold hover:bg-danger/90 transition-all shadow-none  text-xs md:text-sm tracking-wide"
                >
                    <span className="hidden xs:inline">Finish</span>
                    <span className="xs:hidden">End</span>
                    <Send className="w-3 h-3 md:w-4 md:h-4" />
                </button>
            </header>

            {/* Main Area */}
            <main className="flex-1 max-w-6xl w-full mx-auto p-3 md:p-6 flex flex-col">
                {/* Progress Bar */}
                <div className="w-full bg-muted rounded-full h-2.5 mb-4 p-0.5 border border-border shadow-none overflow-hidden">
                    <div
                        className="bg-primary h-full rounded-full transition-all duration-700 ease-out shadow-none"
                        style={{ width: `${((currentQuestionIndex + 1) / questions.length) * 100}%` }}
                    ></div>
                </div>

                {/* Question Card Area */}
                <div className="flex-1 flex flex-col lg:flex-row gap-4 md:gap-6 items-stretch">
                    {/* Content Section - Order first on mobile so question + nav visible without scroll */}
                    <div className="flex-1 flex flex-col h-full order-1 lg:order-2 min-w-0">
                        <div className="flex-1 bg-card rounded-xl md:rounded-xl shadow-none p-4 md:p-10 border border-border relative overflow-hidden flex flex-col">
                            <div className="relative z-10 flex-1 flex flex-col">
                                <div className="flex items-center justify-between mb-6">
                                    <span className="text-xs md:text-xs font-semibold text-primary tracking-wide bg-primary/10 px-4 py-1.5 rounded-full">Item {currentQuestionIndex + 1} / {questions.length}</span>
                                    <span className="text-xs md:text-xs font-semibold text-muted-foreground/40 bg-muted px-4 py-1.5 rounded-full tracking-wide border border-border">
                                        {currentQuestion?.questionType === 'theory'
                                            ? 'Theory / Essay'
                                            : currentQuestion?.questionType === 'dropdown'
                                                ? 'Candidate Information'
                                                : 'Multiple Choice'}
                                    </span>
                                </div>

                                <div className="text-xl md:text-3xl font-semibold text-foreground mb-8 leading-tight tracking-tight">
                                    <Markdown>{currentQuestion?.questionText}</Markdown>
                                </div>

                                <div className="flex-1">
                                    {currentQuestion?.questionType === 'mcq' ? (
                                        <div className={`grid grid-cols-1 ${currentQuestion?.options?.length > 3 ? 'md:grid-cols-2' : ''} gap-4`}>
                                            {currentQuestion?.options.map((opt, oIdx) => (
                                                <button
                                                    key={oIdx}
                                                    onClick={() => setAnswers({ ...answers, [getQuestionAnswerKey(currentQuestion, currentQuestionIndex)]: opt })}
                                                    className={`group p-4 md:p-5 rounded-xl border-2 text-left transition-all flex items-center ${getQuestionAnswer(currentQuestion, currentQuestionIndex) === opt
                                                        ? 'border-primary bg-primary/10 shadow-none '
                                                        : 'border-muted bg-muted hover:bg-muted hover:border-border'
                                                        }`}
                                                >
                                                    <div className={`w-8 h-8 md:w-10 md:h-10 rounded-xl flex items-center justify-center font-semibold text-xs md:text-base mr-5 transition-all ${getQuestionAnswer(currentQuestion, currentQuestionIndex) === opt
                                                        ? 'bg-primary text-white shadow-none '
                                                        : 'bg-card border-2 border-border text-muted-foreground/40 group-hover:border-primary/50 group-hover:text-primary'
                                                        }`}>
                                                        {String.fromCharCode(65 + oIdx)}
                                                    </div>
                                                    <span className={`text-sm md:text-lg font-semibold transition-colors ${getQuestionAnswer(currentQuestion, currentQuestionIndex) === opt ? 'text-foreground' : 'text-muted-foreground'
                                                        }`}>
                                                        <MathText text={opt} />
                                                    </span>
                                                </button>
                                            ))}
                                        </div>
                                    ) : currentQuestion?.questionType === 'dropdown' ? (
                                        <div className="max-w-xl space-y-3">
                                            <label className="text-xs font-semibold text-muted-foreground tracking-wide">Select an option</label>
                                            <select
                                                value={getQuestionAnswer(currentQuestion, currentQuestionIndex) || ''}
                                                onChange={(e) => setAnswers({
                                                    ...answers,
                                                    [getQuestionAnswerKey(currentQuestion, currentQuestionIndex)]: e.target.value
                                                })}
                                                className="w-full rounded-xl border border-border bg-muted px-4 py-4 text-base font-semibold text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
                                            >
                                                <option value="">Choose an option</option>
                                                {currentQuestion?.options?.map((option, optionIndex) => (
                                                    <option key={optionIndex} value={option}>{option}</option>
                                                ))}
                                            </select>
                                            <p className="text-xs text-muted-foreground">This response is for candidate information and does not affect your score.</p>
                                        </div>
                                    ) : (
                                        <div className="h-full flex flex-col">
                                            <label className="text-xs font-semibold text-muted-foreground tracking-wide mb-4">Detailed Response</label>
                                            <textarea
                                                rows="8"
                                                placeholder="Write your answer here..."
                                                value={answers[currentQuestionIndex] || ''}
                                                onChange={(e) => setAnswers({ ...answers, [currentQuestionIndex]: e.target.value })}
                                                className="w-full flex-1 p-6 md:p-8 bg-muted border-2 border-transparent focus:border-primary focus:bg-card rounded-xl md:rounded-xl transition-all outline-none font-medium text-foreground text-sm md:text-lg resize-none shadow-none placeholder:text-muted-foreground/20"
                                            />
                                        </div>
                                    )}
                                </div>
                            </div>

                            <div className="absolute top-0 right-0 w-64 h-64 bg-primary/5 rounded-full -mr-32 -mt-32  pointer-events-none"></div>
                        </div>

                        {/* Navigation Controls */}
                        <div className="mt-6 flex items-center justify-between gap-4 flex-shrink-0">
                            <button
                                disabled={currentQuestionIndex === 0}
                                onClick={() => setCurrentQuestionIndex(prev => prev - 1)}
                                className={`flex items-center space-x-2 px-6 py-3 bg-card border border-border rounded-xl font-semibold text-muted-foreground hover:bg-muted transition-all shadow-none ${currentQuestionIndex === 0 ? 'invisible' : ''}`}
                            >
                                <ChevronLeft className="w-5 h-5" />
                                <span className="text-sm tracking-wide">Back</span>
                            </button>

                            {currentQuestionIndex === questions.length - 1 ? (
                                <button
                                    onClick={() => submitExam()}
                                    className="flex items-center space-x-2 px-8 py-3 bg-success text-white rounded-xl font-semibold text-sm hover:shadow-none  hover:bg-success/90 transition-all tracking-wide"
                                >
                                    <span>Submit</span>
                                    <Send className="w-5 h-5 ml-1" />
                                </button>
                            ) : (
                                <button
                                    onClick={() => setCurrentQuestionIndex(prev => prev + 1)}
                                    className="flex items-center space-x-2 px-10 py-3 bg-foreground text-background rounded-xl font-semibold text-sm hover:opacity-90 transition-all shadow-none tracking-wide"
                                >
                                    <span>Next</span>
                                    <ChevronRight className="w-5 h-5 ml-1" />
                                </button>
                            )}
                        </div>
                    </div>

                    {/* Navigation Sidebar / Question Map - Below content on mobile (order-2), left sidebar on desktop */}
                    <div className="w-full lg:w-48 flex flex-col order-2 lg:order-1 lg:flex-shrink-0">
                        {/* Mobile: collapsible header */}
                        <button
                            type="button"
                            onClick={() => setMobileMapExpanded(!mobileMapExpanded)}
                            className="lg:hidden flex items-center justify-between w-full p-4 bg-card rounded-xl border border-border shadow-none mb-2"
                            aria-expanded={mobileMapExpanded}
                        >
                            <span className="text-xs font-semibold text-muted-foreground/60 tracking-wide">
                                Progress Monitor · {currentQuestionIndex + 1} / {questions.length}
                            </span>
                            {mobileMapExpanded ? (
                                <ChevronUp className="w-4 h-4 text-muted-foreground/30" />
                            ) : (
                                <ChevronDown className="w-4 h-4 text-muted-foreground/30" />
                            )}
                        </button>
                        {/* Desktop: always-visible label */}
                        <h3 className="hidden lg:block text-xs font-semibold text-muted-foreground/30 tracking-[0.3em] mb-3 px-2">Progress Map</h3>
                        <div className={`grid grid-cols-6 xs:grid-cols-8 sm:grid-cols-10 lg:grid-cols-3 xl:grid-cols-4 gap-1.5 p-2 bg-white rounded-xl border border-gray-100 shadow-none overflow-y-auto lg:max-h-[400px] ${!mobileMapExpanded ? 'hidden lg:grid' : ''}`}>
                            {questions.map((_, idx) => (
                                <button
                                    key={idx}
                                    onClick={() => {
                                        setCurrentQuestionIndex(idx);
                                        setMobileMapExpanded(false);
                                    }}
                                    className={`aspect-square rounded-xl flex items-center justify-center text-xs md:text-xs font-semibold transition-all ${idx === currentQuestionIndex
                                        ? 'bg-primary text-white shadow-none scale-105'
                                            : getQuestionAnswer(questions[idx], idx) !== undefined
                                            ? 'bg-emerald-50 text-emerald-600 border border-emerald-100'
                                            : 'bg-gray-50 text-gray-400 hover:bg-gray-100 border border-gray-100'
                                        }`}
                                >
                                    {idx + 1}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
            </main>

            {/* Tab-switch warning */}
            {showTabSwitchWarning && !finished && (
                <div
                    className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/80 p-4"
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="tab-switch-warning-title"
                    aria-describedby="tab-switch-warning-description"
                >
                    <div className="w-full max-w-md rounded-xl border border-amber-500/30 bg-card p-6 text-center text-foreground shadow-2xl sm:p-8">
                        <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-500">
                            <AlertCircle className="h-8 w-8" />
                        </div>
                        <h2 id="tab-switch-warning-title" className="text-xl font-semibold tracking-tight">
                            Please stay on the exam
                        </h2>
                        <p id="tab-switch-warning-description" className="mt-3 text-sm leading-relaxed text-muted-foreground">
                            Leaving the exam tab may result in your attempt being automatically submitted.
                            Return to this tab and acknowledge this warning to continue.
                        </p>
                        <button
                            type="button"
                            autoFocus
                            onClick={() => setShowTabSwitchWarning(false)}
                            className="mt-6 w-full rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-white transition hover:bg-primary/90 focus:outline-none focus:ring-2 focus:ring-primary/50"
                        >
                            I Understand — Continue Exam
                        </button>
                    </div>
                </div>
            )}

            {/* Access Denied Modal */}
            {showAccessModal && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-background  animate-in fade-in duration-300">
                    <div className="bg-card rounded-xl shadow-none max-w-md w-full p-12 text-center border border-border animate-in slide-in-from-bottom-8 duration-500">
                        <div className="bg-rose-500/10 w-24 h-24 rounded-full flex items-center justify-center mx-auto mb-8 text-rose-500 shadow-none">
                            <AlertCircle className="w-12 h-12" />
                        </div>
                        <h3 className="text-3xl font-semibold text-foreground mb-4 tracking-tight">Access Denied</h3>
                        <p className="text-muted-foreground font-medium mb-10 leading-relaxed">
                            {accessError || "You don't have permission to access this assessment. Please check your enrollment status or contact your instructor."}
                        </p>
                        <div className="space-y-4">
                            <button
                                onClick={() => navigate('/dashboard')}
                                className="w-full py-5 bg-foreground text-background rounded-xl font-semibold tracking-wide text-xs hover:opacity-90 transition-all flex items-center justify-center space-x-3 shadow-none"
                            >
                                <LogOut className="w-5 h-5 rotate-180" />
                                <span>Go to Dashboard</span>
                            </button>
                            <button
                                onClick={() => setShowAccessModal(false)}
                                className="w-full py-5 bg-muted text-muted-foreground rounded-xl font-semibold tracking-wide text-xs hover:bg-muted/80 transition-all"
                            >
                                Dismiss
                            </button>
                        </div>
                    </div>
                </div>
            )}
            {/* Submit Confirmation Modal */}
            <ConfirmationModal
                show={showSubmitModal}
                onClose={() => setShowSubmitModal(false)}
                onConfirm={() => submitExam(false)}
                title="Finalize Assessment"
                message="Are you sure you want to finalize and submit your assessment? Once submitted, you will not be able to change your answers."
                confirmText="Finish Assessment"
                confirmButtonColor="bg-primary hover:bg-primary/90"
                isLoading={loading}
                icon={Send}
                iconBg="bg-primary/10"
                iconColor="text-primary"
            />
        </div>
    );
};

export default ExamCenter;