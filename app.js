let questions = [];
let history = { stats: { total: 0, correct: 0, wrong: 0, accuracy: 0 }, wrong: [], recent_accuracy: 0 };
let currentQuiz = [];
let currentIndex = 0;
let selectedAnswer = null;
let isAnswered = false;

const typeNames = {
    'single': '单选题',
    'multiple': '多选题',
    'judge': '判断题',
    'fill': '填空题'
};

async function fetchData() {
    try {
        const qRes = await fetch('/api/questions');
        const qData = await qRes.json();
        questions = qData.questions || [];
        
        const hRes = await fetch('/api/history');
        history = await hRes.json();
        
        updateUI();
    } catch (e) {
        console.error('Failed to fetch data:', e);
    }
}

async function addQuestions(newQuestions) {
    try {
        const res = await fetch('/api/questions/add', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ questions: newQuestions })
        });
        const result = await res.json();
        
        if (result.skipped_count > 0) {
            let msg = `成功导入 ${result.imported_count} 道题目\n`;
            msg += `跳过 ${result.skipped_count} 道题目:\n`;
            result.skipped.forEach((s, i) => {
                msg += `  ${i + 1}. 第${s.index}题: ${s.reasons.join(', ')}\n`;
            });
            alert(msg);
        } else {
            alert(`成功导入 ${result.imported_count} 道题目！`);
        }
        
        await fetchData();
        return result;
    } catch (e) {
        console.error('Failed to add questions:', e);
        alert('导入失败，请检查JSON格式！');
    }
}

async function clearQuestions() {
    try {
        await fetch('/api/questions/clear', { method: 'POST' });
        questions = [];
        updateUI();
    } catch (e) {
        console.error('Failed to clear questions:', e);
    }
}

async function addRecord(record) {
    try {
        await fetch('/api/history/add', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ record })
        });
        await fetchData();
    } catch (e) {
        console.error('Failed to add record:', e);
    }
}

async function resetHistory() {
    try {
        await fetch('/api/history/reset', { method: 'POST' });
        history = { stats: { total: 0, correct: 0, wrong: 0, accuracy: 0 }, wrong: [], recent_accuracy: 0 };
        updateUI();
    } catch (e) {
        console.error('Failed to reset history:', e);
    }
}

function getRecentAccuracy() {
    return history.recent_accuracy || 0;
}

function getRecommendedDifficulty() {
    const accuracy = getRecentAccuracy();
    if (history.stats.total < 5) return null;
    if (accuracy > 80) return '增加难度';
    if (accuracy < 40) return '降低难度';
    return null;
}

function filterQuestions() {
    let filtered = [...questions];
    
    const mode = document.getElementById('modeSelect').value;
    const difficulty = document.getElementById('difficultyFilter').value;
    const tag = document.getElementById('tagFilter').value;
    const adaptive = document.getElementById('adaptiveMode').checked;
    
    if (mode === 'wrong') {
        filtered = filtered.filter(q => history.wrong.includes(q.id));
    }
    
    if (difficulty) {
        filtered = filtered.filter(q => q.difficulty === parseInt(difficulty));
    }
    
    if (tag) {
        filtered = filtered.filter(q => q.tags && q.tags.includes(tag));
    }
    
    if (adaptive) {
        const rec = getRecommendedDifficulty();
        if (rec === '增加难度') {
            const maxDiff = Math.max(...filtered.map(q => q.difficulty));
            filtered = filtered.filter(q => q.difficulty >= maxDiff - 1);
        } else if (rec === '降低难度') {
            const minDiff = Math.min(...filtered.map(q => q.difficulty));
            filtered = filtered.filter(q => q.difficulty <= minDiff + 1);
        }
    }
    
    if (mode === 'random') {
        filtered = shuffleArray(filtered);
    }
    
    return filtered;
}

function shuffleArray(array) {
    const arr = [...array];
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}

function startQuiz() {
    currentQuiz = filterQuestions();
    if (currentQuiz.length === 0) {
        alert('没有符合条件的题目！');
        return;
    }
    currentIndex = 0;
    document.getElementById('quizArea').classList.remove('hidden');
    document.getElementById('emptyState').classList.add('hidden');
    showQuestion();
}

function showQuestion() {
    const question = currentQuiz[currentIndex];
    isAnswered = false;
    selectedAnswer = question.type === 'multiple' ? [] : null;
    
    document.getElementById('progressText').textContent = `第 ${currentIndex + 1} / ${currentQuiz.length} 题`;
    document.getElementById('progressFill').style.width = `${((currentIndex + 1) / currentQuiz.length) * 100}%`;
    
    const rec = getRecommendedDifficulty();
    document.getElementById('recommendedDifficulty').textContent = rec ? `💡 推荐: ${rec}` : '';
    
    document.getElementById('questionType').textContent = typeNames[question.type];
    document.getElementById('questionDifficulty').textContent = '⭐'.repeat(question.difficulty);
    document.getElementById('questionStem').textContent = question.stem;
    
    const tagsHtml = (question.tags || []).map(t => `<span class="tag">${t}</span>`).join('');
    document.getElementById('questionTags').innerHTML = tagsHtml;
    
    renderOptions(question);
    
    document.getElementById('resultArea').classList.add('hidden');
    document.getElementById('submitBtn').classList.remove('hidden');
    document.getElementById('skipBtn').classList.remove('hidden');
    document.getElementById('nextBtn').classList.add('hidden');
}

function renderOptions(question) {
    const optionsArea = document.getElementById('optionsArea');
    
    if (question.type === 'fill') {
        optionsArea.innerHTML = `<input type="text" class="blan-fill" id="fillInput" placeholder="请输入答案">`;
        document.getElementById('fillInput').addEventListener('input', (e) => {
            selectedAnswer = e.target.value;
        });
        return;
    }
    
    let options = [];
    if (question.type === 'judge') {
        options = [
            { label: '正确', value: '正确' },
            { label: '错误', value: '错误' }
        ];
    } else {
        options = question.options.map((opt, idx) => ({
            label: String.fromCharCode(65 + idx),
            value: opt
        }));
    }
    
    optionsArea.innerHTML = options.map(opt => `
        <div class="option" data-value="${opt.label}">
            <span class="option-label">${opt.label}</span>
            <span class="option-text">${opt.value}</span>
        </div>
    `).join('');
    
    optionsArea.querySelectorAll('.option').forEach(option => {
        option.addEventListener('click', () => handleOptionClick(option, question.type));
    });
}

function handleOptionClick(optionEl, type) {
    if (isAnswered) return;
    
    const value = optionEl.dataset.value;
    
    if (type === 'multiple') {
        if (selectedAnswer.includes(value)) {
            selectedAnswer = selectedAnswer.filter(v => v !== value);
            optionEl.classList.remove('selected');
        } else {
            selectedAnswer.push(value);
            optionEl.classList.add('selected');
        }
    } else {
        document.querySelectorAll('.option').forEach(o => o.classList.remove('selected'));
        selectedAnswer = value;
        optionEl.classList.add('selected');
    }
}

function submitAnswer() {
    if (selectedAnswer === null || (Array.isArray(selectedAnswer) && selectedAnswer.length === 0)) {
        alert('请先选择答案！');
        return;
    }
    
    isAnswered = true;
    const question = currentQuiz[currentIndex];
    let correct = false;
    
    if (question.type === 'fill') {
        correct = selectedAnswer.trim().toLowerCase() === question.answer.trim().toLowerCase();
    } else if (question.type === 'multiple') {
        const sortedSelected = [...selectedAnswer].sort().join(',');
        const sortedAnswer = Array.isArray(question.answer) 
            ? [...question.answer].sort().join(',') 
            : question.answer;
        correct = sortedSelected === sortedAnswer;
    } else {
        correct = selectedAnswer === question.answer;
    }
    
    showResult(correct, question);
    
    addRecord({
        question_id: question.id,
        answer: selectedAnswer,
        correct: correct,
        timestamp: Date.now()
    });
    
    document.getElementById('submitBtn').classList.add('hidden');
    document.getElementById('skipBtn').classList.add('hidden');
    document.getElementById('nextBtn').classList.remove('hidden');
}

function showResult(correct, question) {
    const resultArea = document.getElementById('resultArea');
    resultArea.classList.remove('hidden');
    
    document.getElementById('resultIcon').textContent = correct ? '✅' : '❌';
    document.getElementById('correctAnswer').textContent = correct ? '回答正确！' : `正确答案: ${Array.isArray(question.answer) ? question.answer.join(', ') : question.answer}`;
    document.getElementById('explanation').textContent = `解析: ${question.explanation || '暂无解析'}`;
    
    if (question.type !== 'fill') {
        document.querySelectorAll('.option').forEach(option => {
            const value = option.dataset.value;
            const isAnswer = question.type === 'multiple' 
                ? (Array.isArray(question.answer) ? question.answer : [question.answer]).includes(value)
                : value === question.answer;
            const isSelected = question.type === 'multiple'
                ? selectedAnswer.includes(value)
                : selectedAnswer === value;
            
            if (isAnswer) option.classList.add('correct');
            else if (isSelected && !isAnswer) option.classList.add('wrong');
        });
    }
}

function skipQuestion() {
    const question = currentQuiz[currentIndex];
    addRecord({
        question_id: question.id,
        answer: null,
        correct: null,
        skipped: true,
        timestamp: Date.now()
    });
    nextQuestion();
}

function nextQuestion() {
    currentIndex++;
    if (currentIndex >= currentQuiz.length) {
        alert('刷题完成！');
        document.getElementById('quizArea').classList.add('hidden');
        document.getElementById('emptyState').classList.remove('hidden');
        return;
    }
    showQuestion();
}

function updateUI() {
    updateStats();
    updateTagFilter();
    updateQuestionList();
    updateWrongList();
    updateStatsPage();
}

function updateStats() {
    document.getElementById('totalStats').textContent = `总题数: ${questions.length}`;
    document.getElementById('wrongStats').textContent = `错题数: ${history.wrong.length}`;
    document.getElementById('accuracyStats').textContent = `正确率: ${history.stats.accuracy}%`;
    
    if (questions.length === 0) {
        document.getElementById('quizArea').classList.add('hidden');
        document.getElementById('emptyState').classList.remove('hidden');
    } else {
        document.getElementById('emptyState').classList.add('hidden');
    }
}

function updateTagFilter() {
    const tags = new Set();
    questions.forEach(q => {
        if (q.tags) q.tags.forEach(t => tags.add(t));
    });
    
    const tagFilter = document.getElementById('tagFilter');
    tagFilter.innerHTML = '<option value="">全部标签</option>' + 
        [...tags].map(t => `<option value="${t}">${t}</option>`).join('');
}

function updateQuestionList() {
    document.getElementById('questionCount').textContent = questions.length;
    const list = document.getElementById('questionList');
    list.innerHTML = questions.slice(0, 20).map(q => `
        <div class="question-item">
            <div class="question-item-header">
                <span class="question-item-type">${typeNames[q.type]}</span>
                <span>${'⭐'.repeat(q.difficulty)}</span>
            </div>
            <div class="question-item-stem">${q.stem.substring(0, 60)}${q.stem.length > 60 ? '...' : ''}</div>
            <div class="question-item-meta">
                <span>ID: ${q.id}</span>
                <span>标签: ${(q.tags || []).join(', ') || '无'}</span>
            </div>
        </div>
    `).join('');
    
    if (questions.length > 20) {
        list.innerHTML += `<p style="text-align: center; color: #718096; padding: 12px;">... 还有 ${questions.length - 20} 道题目</p>`;
    }
}

function updateWrongList() {
    document.getElementById('wrongCount').textContent = history.wrong.length;
    const list = document.getElementById('wrongList');
    
    const wrongQuestions = questions.filter(q => history.wrong.includes(q.id));
    
    list.innerHTML = wrongQuestions.slice(0, 10).map(q => `
        <div class="question-item">
            <div class="question-item-header">
                <span class="question-item-type">${typeNames[q.type]}</span>
                <span>${'⭐'.repeat(q.difficulty)}</span>
            </div>
            <div class="question-item-stem">${q.stem.substring(0, 60)}${q.stem.length > 60 ? '...' : ''}</div>
        </div>
    `).join('');
    
    if (wrongQuestions.length === 0) {
        list.innerHTML = '<p style="text-align: center; color: #718096; padding: 20px;">暂无错题，继续加油！</p>';
    } else if (wrongQuestions.length > 10) {
        list.innerHTML += `<p style="text-align: center; color: #718096; padding: 12px;">... 还有 ${wrongQuestions.length - 10} 道错题</p>`;
    }
}

function updateStatsPage() {
    document.getElementById('statTotal').textContent = history.stats.total;
    document.getElementById('statCorrect').textContent = history.stats.correct;
    document.getElementById('statWrong').textContent = history.stats.wrong;
    document.getElementById('statAccuracy').textContent = `${history.stats.accuracy}%`;
    
    const recentAccuracy = getRecentAccuracy();
    document.getElementById('recentAccuracy').textContent = `${recentAccuracy}%`;
    document.getElementById('accuracyFill').style.width = `${recentAccuracy}%`;
}

function initTabs() {
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
            document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
            btn.classList.add('active');
            document.getElementById(btn.dataset.tab).classList.add('active');
        });
    });
}

function initEvents() {
    document.getElementById('startBtn').addEventListener('click', startQuiz);
    document.getElementById('submitBtn').addEventListener('click', submitAnswer);
    document.getElementById('skipBtn').addEventListener('click', skipQuestion);
    document.getElementById('nextBtn').addEventListener('click', nextQuestion);
    
    document.getElementById('importBtn').addEventListener('click', async () => {
        const text = document.getElementById('importArea').value;
        try {
            const newQuestions = JSON.parse(text);
            await addQuestions(newQuestions);
            document.getElementById('importArea').value = '';
        } catch (e) {
            alert('导入失败，请检查JSON格式！');
        }
    });
    
    document.getElementById('clearBtn').addEventListener('click', () => {
        if (confirm('确定要清空所有题目吗？')) {
            clearQuestions();
        }
    });
    
    document.getElementById('resetBtn').addEventListener('click', () => {
        if (confirm('确定要重置所有学习记录吗？')) {
            resetHistory();
        }
    });
    
    document.getElementById('practiceWrongBtn').addEventListener('click', () => {
        document.getElementById('modeSelect').value = 'wrong';
        document.querySelector('[data-tab="quiz"]').click();
        startQuiz();
    });
}

document.addEventListener('DOMContentLoaded', () => {
    initTabs();
    initEvents();
    fetchData();
});
