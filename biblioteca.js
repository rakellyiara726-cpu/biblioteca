/* =============================================
   BIBLIOTECA ESCOLAR — biblioteca.js
   Banco de dados: window.storage (Artifact Storage)
   + localStorage como fallback local
   ============================================= */

// ===== DB LAYER =====
const DB_KEY = 'biblioteca-db-v1';

const defaultData = {
    alunos: [],
    livros: [],
    emprestimos: [],
    credenciais: { email: 'admin@biblioteca.com', senha: 'admin123' },
    meta: { version: 1, lastUpdate: new Date().toISOString() }
};

// Cache em memória para evitar múltiplas leituras
let _dbCache = null;
let _dbDirty = false;

async function dbRead() {
    try {
        if (window.storage) {
            const result = await window.storage.get(DB_KEY, true); // shared=true
            if (result && result.value) {
                _dbCache = JSON.parse(result.value);
                return _dbCache;
            }
        }
    } catch (e) { /* fallback */ }

    // Fallback: localStorage
    try {
        const raw = localStorage.getItem(DB_KEY);
        if (raw) { _dbCache = JSON.parse(raw); return _dbCache; }
    } catch (e) { /* ignore */ }

    _dbCache = JSON.parse(JSON.stringify(defaultData));
    return _dbCache;
}

async function dbWrite(data) {
    _dbCache = data;
    data.meta = { ...(data.meta || {}), lastUpdate: new Date().toISOString() };
    const serialized = JSON.stringify(data);

    setSyncStatus('syncing');

    let storageSaved = false;
    try {
        if (window.storage) {
            await window.storage.set(DB_KEY, serialized, true); // shared=true
            storageSaved = true;
        }
    } catch (e) { /* fallback */ }

    // Sempre salvar no localStorage como backup
    try { localStorage.setItem(DB_KEY, serialized); } catch (e) { /* ignore */ }

    setSyncStatus('synced');
    _dbDirty = false;

    // Notificar outras abas
    try {
        localStorage.setItem('biblioteca-sync-ts', Date.now().toString());
    } catch (e) { /* ignore */ }

    return storageSaved;
}

// Compat wrappers síncronos (usam o cache)
function getBibliotecaData() {
    if (_dbCache) return JSON.parse(JSON.stringify(_dbCache));
    // Tenta ler do localStorage de forma síncrona como fallback
    try {
        const raw = localStorage.getItem(DB_KEY);
        if (raw) return JSON.parse(raw);
    } catch (e) { /* ignore */ }
    return JSON.parse(JSON.stringify(defaultData));
}

function saveBibliotecaData(data) {
    dbWrite(data); // async, fire & forget
}

// ===== SYNC STATUS =====
function setSyncStatus(status) {
    const badge = document.querySelector('.sync-badge');
    if (!badge) return;
    badge.className = `sync-badge ${status}`;
    const dot = badge.querySelector('.dot');
    const label = badge.querySelector('.sync-label');
    if (status === 'syncing') {
        if (label) label.textContent = 'Sincronizando…';
    } else if (status === 'synced') {
        if (label) label.textContent = 'Dados salvos';
        setTimeout(() => {
            badge.className = 'sync-badge';
            if (label) label.textContent = 'Sincronizado';
        }, 2000);
    }
}

// ===== TOAST =====
function showToast(msg, type = 'success') {
    let container = document.querySelector('.toast-container');
    if (!container) {
        container = document.createElement('div');
        container.className = 'toast-container';
        document.body.appendChild(container);
    }
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    const icon = type === 'success' ? 'fa-check-circle' : 'fa-exclamation-circle';
    toast.innerHTML = `<i class="fas ${icon}"></i><span>${msg}</span>`;
    container.appendChild(toast);
    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transition = 'opacity 0.4s';
        setTimeout(() => toast.remove(), 400);
    }, 3500);
}

// ===== AUTH =====
function checkAuth() {
    const isAuth = sessionStorage.getItem('authenticated');
    const onLogin = window.location.pathname.includes('login.html');
    if (!isAuth && !onLogin) { window.location.href = 'login.html'; return; }
    if (isAuth && onLogin) { window.location.href = 'index.html'; }
}

// ===== HELPERS =====
function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    const div = document.createElement('div');
    div.appendChild(document.createTextNode(String(str)));
    return div.innerHTML;
}

function formatDate(dateString) {
    if (!dateString) return '—';
    try {
        const date = new Date(dateString + 'T00:00:00');
        const dia = String(date.getDate()).padStart(2, '0');
        const mes = String(date.getMonth() + 1).padStart(2, '0');
        const ano = date.getFullYear();
        return `${dia}/${mes}/${ano}`;
    } catch (e) { return dateString; }
}

// ===== STATS =====
function updateStats() {
    const data = getBibliotecaData();
    const livros = data.livros || [];
    const totalDisponiveis = livros.reduce((s, l) => s + (l.disponiveis || 0), 0);

    const el = (id) => document.getElementById(id);
    if (el('livrosDisponiveis')) el('livrosDisponiveis').textContent = totalDisponiveis;
    if (el('alunosCadastrados')) el('alunosCadastrados').textContent = (data.alunos || []).length;
    if (el('emprestimosRealizados')) el('emprestimosRealizados').textContent = (data.emprestimos || []).length;
}

function updateLivrosStats() {
    const data = getBibliotecaData();
    const livros = data.livros || [];
    const el = (id) => document.getElementById(id);
    if (el('totalLivros')) el('totalLivros').textContent = livros.length;
    if (el('totalDisponiveis')) {
        const totalDisp = livros.reduce((s, l) => s + (l.disponiveis || 0), 0);
        el('totalDisponiveis').textContent = totalDisp;
    }
}

// ===== LOGIN =====
const loginForm = document.getElementById('loginForm');
if (loginForm) {
    loginForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        const email = document.getElementById('loginEmail').value.trim();
        const senha = document.getElementById('loginPassword').value;
        const errEl = document.getElementById('loginError');

        const data = await dbRead();
        if (email === data.credenciais.email && senha === data.credenciais.senha) {
            sessionStorage.setItem('authenticated', 'true');
            window.location.href = 'index.html';
        } else {
            errEl.textContent = 'E-mail ou senha incorretos. Tente novamente.';
            errEl.classList.add('show');
            setTimeout(() => errEl.classList.remove('show'), 4000);
        }
    });
}

// ===== LOGOUT =====
const logoutBtn = document.getElementById('logoutBtn');
if (logoutBtn) {
    logoutBtn.addEventListener('click', function () {
        sessionStorage.removeItem('authenticated');
        window.location.href = 'login.html';
    });
}

// ===== CADASTRO DE ALUNO =====
const cadastroForm = document.getElementById('cadastroForm');
if (cadastroForm) {
    cadastroForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        const nome = document.getElementById('nomeCompleto').value.trim();
        const matricula = document.getElementById('matricula').value.trim();
        const turma = document.getElementById('turma').value.trim();
        const email = document.getElementById('email').value.trim();
        const senha = document.getElementById('senha').value;
        const msgEl = document.getElementById('formMessage');

        const showMsg = (txt, type) => {
            msgEl.textContent = txt;
            msgEl.className = `form-message ${type}`;
            if (type === 'success') setTimeout(() => msgEl.className = 'form-message', 5000);
        };

        if (!nome || !matricula || !turma || !email || !senha) return showMsg('Preencha todos os campos obrigatórios!', 'error');
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return showMsg('E-mail inválido!', 'error');
        if (senha.length < 6) return showMsg('A senha deve ter no mínimo 6 caracteres!', 'error');

        const data = await dbRead();
        if ((data.alunos || []).some(a => a.matricula === matricula))
            return showMsg('Matrícula já cadastrada no sistema!', 'error');

        data.alunos = data.alunos || [];
        data.alunos.push({ nome, matricula, turma, email, senha, dataCadastro: new Date().toISOString() });
        await dbWrite(data);

        showMsg(`Aluno "${nome}" cadastrado com sucesso!`, 'success');
        cadastroForm.reset();
        showToast(`Aluno ${nome} cadastrado!`);
        updateStats();
    });
}

// ===== HISTÓRICO DE ALUNOS =====
async function loadHistoricoAlunos() {
    const tbody = document.getElementById('tbodyHistoricoAlunos');
    if (!tbody) return;

    const data = await dbRead();
    const alunos = data.alunos || [];
    tbody.innerHTML = '';

    const el = document.getElementById('totalAlunos');
    if (el) el.textContent = alunos.length;

    if (alunos.length === 0) {
        tbody.innerHTML = `<tr><td colspan="6"><div class="empty-state"><i class="fas fa-user-slash"></i><p>Nenhum aluno cadastrado ainda.</p></div></td></tr>`;
        return;
    }

    alunos.forEach(aluno => {
        const tr = document.createElement('tr');
        tr.dataset.matricula = aluno.matricula;
        tr.innerHTML = `
            <td>${escapeHtml(aluno.matricula)}</td>
            <td>${escapeHtml(aluno.nome)}</td>
            <td>${escapeHtml(aluno.turma)}</td>
            <td>${escapeHtml(aluno.email)}</td>
            <td>${formatDate((aluno.dataCadastro || '').split('T')[0])}</td>
            <td>
                <button class="btn-action edit" title="Editar aluno" onclick="editarAluno('${escapeHtml(aluno.matricula)}')">
                    <i class="fas fa-edit"></i>
                </button>
                <button class="btn-action delete" title="Excluir aluno" onclick="excluirAluno('${escapeHtml(aluno.matricula)}')">
                    <i class="fas fa-trash-alt"></i>
                </button>
            </td>`;
        tbody.appendChild(tr);
    });
}

window.buscarAlunoHistorico = function () {
    const filter = (document.getElementById('buscarAluno')?.value || '').toLowerCase();
    const rows = document.querySelectorAll('#tbodyHistoricoAlunos tr[data-matricula]');
    rows.forEach(row => {
        row.style.display = row.textContent.toLowerCase().includes(filter) ? '' : 'none';
    });
};

window.excluirAluno = async function (matricula) {
    if (!confirm(`Excluir aluno com matrícula ${matricula}? Esta ação é irreversível.`)) return;
    const data = await dbRead();
    data.alunos = (data.alunos || []).filter(a => a.matricula !== matricula);
    await dbWrite(data);
    showToast('Aluno excluído com sucesso.', 'success');
    loadHistoricoAlunos();
    updateStats();
};

window.editarAluno = async function (matricula) {
    const data = await dbRead();
    const aluno = (data.alunos || []).find(a => a.matricula === matricula);
    if (!aluno) return;

    document.getElementById('modalEditarAluno')?.remove();

    const overlay = document.createElement('div');
    overlay.id = 'modalEditarAluno';
    overlay.className = 'modal-overlay';
    overlay.innerHTML = `
        <div class="modal-box">
            <h3><i class="fas fa-user-edit"></i> Editar Aluno</h3>
            <div id="editModalMsg" class="modal-msg"></div>
            <div class="modal-form-group">
                <label class="modal-label">Nome Completo</label>
                <input class="modal-input" id="editNome" value="${escapeHtml(aluno.nome)}">
            </div>
            <div class="modal-form-group">
                <label class="modal-label">Turma</label>
                <input class="modal-input" id="editTurma" value="${escapeHtml(aluno.turma)}">
            </div>
            <div class="modal-form-group">
                <label class="modal-label">E-mail</label>
                <input class="modal-input" id="editEmail" value="${escapeHtml(aluno.email)}">
            </div>
            <div class="modal-actions">
                <button class="btn-secondary" onclick="document.getElementById('modalEditarAluno').remove()">
                    <i class="fas fa-times"></i> Cancelar
                </button>
                <button class="btn-primary" onclick="salvarEdicaoAluno('${escapeHtml(matricula)}')">
                    <i class="fas fa-save"></i> Salvar
                </button>
            </div>
        </div>`;
    document.body.appendChild(overlay);
    overlay.addEventListener('click', e => { if (e.target === overlay) overlay.remove(); });
};

window.salvarEdicaoAluno = async function (matricula) {
    const nome = document.getElementById('editNome')?.value.trim();
    const turma = document.getElementById('editTurma')?.value.trim();
    const email = document.getElementById('editEmail')?.value.trim();
    const msgEl = document.getElementById('editModalMsg');

    const setMsg = (txt, type) => { msgEl.textContent = txt; msgEl.className = `modal-msg ${type}`; };

    if (!nome || !turma || !email) return setMsg('Preencha todos os campos!', 'error');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setMsg('E-mail inválido!', 'error');

    const data = await dbRead();
    const idx = (data.alunos || []).findIndex(a => a.matricula === matricula);
    if (idx === -1) return;
    data.alunos[idx] = { ...data.alunos[idx], nome, turma, email };
    await dbWrite(data);

    document.getElementById('modalEditarAluno')?.remove();
    showToast('Dados do aluno atualizados!');
    loadHistoricoAlunos();
    updateStats();
};

if (document.getElementById('tbodyHistoricoAlunos')) {
    loadHistoricoAlunos();
}

// ===== CADASTRO DE LIVROS =====
const livroForm = document.getElementById('livroForm');
if (livroForm) {
    livroForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        const titulo = document.getElementById('tituloLivro').value.trim();
        const autor = document.getElementById('autorLivro').value.trim();
        const categoria = document.getElementById('categoriaLivro').value;
        const isbn = document.getElementById('isbnLivro').value.trim();
        const editora = document.getElementById('editoraLivro').value.trim();
        const ano = document.getElementById('anoPublicacao').value;
        const quantidade = parseInt(document.getElementById('quantidadeLivro').value);
        const msgEl = document.getElementById('livroMessage');

        const showMsg = (txt, type) => {
            msgEl.textContent = txt;
            msgEl.className = `form-message ${type}`;
            if (type === 'success') setTimeout(() => msgEl.className = 'form-message', 5000);
        };

        if (!titulo || !autor || !categoria || !quantidade || quantidade < 1)
            return showMsg('Preencha os campos obrigatórios com valores válidos!', 'error');

        const data = await dbRead();
        data.livros = data.livros || [];

        const novoLivro = {
            id: Date.now(),
            titulo, autor, categoria,
            isbn: isbn || 'N/A',
            editora: editora || 'N/A',
            anoPublicacao: ano || 'N/A',
            quantidade,
            disponiveis: quantidade,
            dataCadastro: new Date().toISOString()
        };

        data.livros.push(novoLivro);
        await dbWrite(data);

        addLivroRow(novoLivro);
        showMsg(`Livro "${titulo}" cadastrado com sucesso!`, 'success');
        livroForm.reset();
        updateLivrosStats();
        updateStats();
        showToast(`Livro "${titulo}" adicionado ao catálogo!`);
    });
}

function addLivroRow(livro) {
    const tbody = document.getElementById('tbodyLivros');
    if (!tbody) return;
    document.getElementById('emptyRowLivros')?.remove();

    const tr = document.createElement('tr');
    tr.dataset.id = livro.id;
    tr.dataset.categoria = livro.categoria;
    tr.innerHTML = `
        <td>${escapeHtml(livro.titulo)}</td>
        <td>${escapeHtml(livro.autor)}</td>
        <td><span class="badge badge-category">${escapeHtml(livro.categoria)}</span></td>
        <td>${escapeHtml(livro.isbn)}</td>
        <td>${livro.quantidade}</td>
        <td><strong>${livro.disponiveis}</strong></td>
        <td>
            <button class="btn-action delete" title="Remover livro" onclick="removerLivro(${livro.id})">
                <i class="fas fa-trash-alt"></i>
            </button>
        </td>`;
    tbody.appendChild(tr);
}

async function loadLivros() {
    const tbody = document.getElementById('tbodyLivros');
    if (!tbody) return;
    const data = await dbRead();
    const livros = data.livros || [];
    tbody.innerHTML = '';

    if (livros.length === 0) {
        tbody.innerHTML = `<tr id="emptyRowLivros"><td colspan="7"><div class="empty-state"><i class="fas fa-book-open"></i><p>Nenhum livro cadastrado ainda.</p></div></td></tr>`;
    } else {
        livros.forEach(addLivroRow);
    }
    updateLivrosStats();
}

window.removerLivro = async function (id) {
    if (!confirm('Remover este livro do catálogo?')) return;
    const data = await dbRead();
    data.livros = (data.livros || []).filter(l => l.id !== id);
    await dbWrite(data);

    const row = document.querySelector(`tr[data-id="${id}"]`);
    if (row) {
        row.style.opacity = '0';
        row.style.transition = 'opacity 0.3s';
        setTimeout(() => {
            row.remove();
            const tbody = document.getElementById('tbodyLivros');
            if (tbody && tbody.children.length === 0) {
                tbody.innerHTML = `<tr id="emptyRowLivros"><td colspan="7"><div class="empty-state"><i class="fas fa-book-open"></i><p>Nenhum livro cadastrado ainda.</p></div></td></tr>`;
            }
            updateLivrosStats();
            updateStats();
        }, 300);
    }
    showToast('Livro removido do catálogo.');
};

window.buscarLivro = function () {
    const filter = (document.getElementById('buscarLivro')?.value || '').toLowerCase();
    const rows = document.querySelectorAll('#tbodyLivros tr[data-id]');
    rows.forEach(row => {
        const titulo = row.cells[0]?.textContent.toLowerCase() || '';
        const autor = row.cells[1]?.textContent.toLowerCase() || '';
        row.style.display = (titulo.includes(filter) || autor.includes(filter)) ? '' : 'none';
    });
};

window.filtrarPorCategoria = function () {
    const cat = document.getElementById('filtrarCategoria')?.value || '';
    const rows = document.querySelectorAll('#tbodyLivros tr[data-id]');
    rows.forEach(row => {
        row.style.display = (!cat || row.dataset.categoria === cat) ? '' : 'none';
    });
};

window.limparFormularioLivro = function () {
    document.getElementById('livroForm')?.reset();
};

if (document.getElementById('tbodyLivros')) loadLivros();

// ===== EMPRÉSTIMOS =====
const emprestimoForm = document.getElementById('emprestimoForm');
if (emprestimoForm) {
    const dataEmpInput = document.getElementById('dataEmprestimo');
    const dataDevInput = document.getElementById('dataDevolucao');

    // Definir data mínima como hoje
    if (dataEmpInput) {
        const hoje = new Date().toISOString().split('T')[0];
        dataEmpInput.min = hoje;
        dataEmpInput.value = hoje;
        // Calcular devolução inicial
        const devDate = new Date();
        devDate.setDate(devDate.getDate() + 30);
        if (dataDevInput) dataDevInput.value = devDate.toISOString().split('T')[0];
    }

    dataEmpInput?.addEventListener('change', function () {
        if (!this.value) return;
        const d = new Date(this.value + 'T00:00:00');
        d.setDate(d.getDate() + 30);
        const ano = d.getFullYear();
        const mes = String(d.getMonth() + 1).padStart(2, '0');
        const dia = String(d.getDate()).padStart(2, '0');
        if (dataDevInput) dataDevInput.value = `${ano}-${mes}-${dia}`;
    });

    emprestimoForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        const nomeLivro = document.getElementById('nomeLivro').value.trim();
        const nomeAluno = document.getElementById('nomeAluno').value.trim();
        const dataEmp = document.getElementById('dataEmprestimo').value;
        const dataDev = document.getElementById('dataDevolucao').value;
        const matriculaInput = document.getElementById('matriculaAluno');
        const msgEl = document.getElementById('emprestimoMessage');

        const showMsg = (txt, type) => {
            msgEl.textContent = txt;
            msgEl.className = `form-message ${type}`;
            if (type === 'success') setTimeout(() => msgEl.className = 'form-message', 5000);
        };

        if (!nomeLivro || !nomeAluno || !dataEmp) return showMsg('Preencha todos os campos obrigatórios!', 'error');

        const data = await dbRead();

        // Verificar se livro existe e tem exemplares disponíveis
        const livroIdx = (data.livros || []).findIndex(l => l.titulo.toLowerCase() === nomeLivro.toLowerCase());
        if (livroIdx !== -1 && data.livros[livroIdx].disponiveis <= 0) {
            return showMsg(`Não há exemplares disponíveis de "${nomeLivro}".`, 'error');
        }

        // Buscar matrícula do aluno
        let matricula = matriculaInput?.value.trim() || '';
        if (!matricula) {
            const alunoFound = (data.alunos || []).find(a => a.nome.toLowerCase() === nomeAluno.toLowerCase());
            matricula = alunoFound ? alunoFound.matricula : 'N/A';
        }

        // Verificar limite de 3 livros por aluno
        const emprestimosAtivos = (data.emprestimos || []).filter(emp =>
            (emp.matricula === matricula || emp.nomeAluno.toLowerCase() === nomeAluno.toLowerCase()) &&
            !emp.devolvido
        );
        if (emprestimosAtivos.length >= 3) {
            return showMsg(`O aluno "${nomeAluno}" já possui 3 empréstimos ativos.`, 'error');
        }

        const novoEmp = {
            id: Date.now(),
            nomeLivro, nomeAluno, matricula,
            dataEmprestimo: dataEmp,
            dataDevolucao: dataDev,
            devolvido: false,
            dataRegistro: new Date().toISOString()
        };

        data.emprestimos = data.emprestimos || [];
        data.emprestimos.push(novoEmp);

        // Reduzir disponíveis
        if (livroIdx !== -1) data.livros[livroIdx].disponiveis--;

        await dbWrite(data);

        addEmprestimoRow(novoEmp);
        updateStats();
        updateLivrosStats();
        showMsg(`Empréstimo de "${nomeLivro}" registrado para ${nomeAluno}!`, 'success');
        emprestimoForm.reset();

        // Redefinir data de empréstimo para hoje
        const hoje = new Date().toISOString().split('T')[0];
        if (dataEmpInput) dataEmpInput.value = hoje;
        const devDate = new Date(); devDate.setDate(devDate.getDate() + 30);
        if (dataDevInput) dataDevInput.value = devDate.toISOString().split('T')[0];

        showToast(`Empréstimo de "${nomeLivro}" registrado!`);
    });
}

function addEmprestimoRow(emp) {
    const tbody = document.getElementById('tbodyEmprestimos');
    if (!tbody) return;
    document.getElementById('emptyRow')?.remove();

    const hoje = new Date().toISOString().split('T')[0];
    const atrasado = !emp.devolvido && emp.dataDevolucao < hoje;
    const badge = emp.devolvido
        ? '<span class="badge" style="background:#e3f2fd;color:#1565c0"><i class="fas fa-check-double"></i> Devolvido</span>'
        : atrasado
            ? '<span class="badge badge-late"><i class="fas fa-clock"></i> Atrasado</span>'
            : '<span class="badge badge-active"><i class="fas fa-check"></i> Ativo</span>';

    const tr = document.createElement('tr');
    tr.id = `row-${emp.id}`;
    if (emp.devolvido) tr.style.opacity = '0.6';

    tr.innerHTML = `
        <td>${escapeHtml(emp.nomeAluno)}</td>
        <td>${escapeHtml(emp.matricula)}</td>
        <td>${escapeHtml(emp.nomeLivro)}</td>
        <td>${formatDate(emp.dataEmprestimo)}</td>
        <td>${formatDate(emp.dataDevolucao)}</td>
        <td>${badge}</td>
        <td>
            ${!emp.devolvido ? `<button class="btn-action devolver" title="Registrar devolução" onclick="devolverEmprestimo(${emp.id})"><i class="fas fa-undo"></i></button>` : ''}
            <button class="btn-action delete" title="Remover registro" onclick="removeRow(${emp.id})"><i class="fas fa-trash-alt"></i></button>
        </td>`;
    tbody.appendChild(tr);
}

async function loadEmprestimos() {
    const tbody = document.getElementById('tbodyEmprestimos');
    if (!tbody) return;
    const data = await dbRead();
    const emprestimos = data.emprestimos || [];
    tbody.innerHTML = '';

    if (emprestimos.length === 0) {
        tbody.innerHTML = `<tr id="emptyRow"><td colspan="7"><div class="empty-state"><i class="fas fa-book-open"></i><p>Nenhum empréstimo registrado ainda.</p></div></td></tr>`;
    } else {
        emprestimos.forEach(emp => addEmprestimoRow(emp));
    }
}

window.devolverEmprestimo = async function (id) {
    if (!confirm('Confirmar devolução deste livro?')) return;
    const data = await dbRead();
    const idx = (data.emprestimos || []).findIndex(e => e.id === id);
    if (idx === -1) return;

    data.emprestimos[idx].devolvido = true;
    data.emprestimos[idx].dataDevolucaoReal = new Date().toISOString().split('T')[0];

    // Restaurar disponível
    const livroIdx = (data.livros || []).findIndex(l =>
        l.titulo.toLowerCase() === data.emprestimos[idx].nomeLivro.toLowerCase()
    );
    if (livroIdx !== -1) {
        data.livros[livroIdx].disponiveis = Math.min(
            data.livros[livroIdx].disponiveis + 1,
            data.livros[livroIdx].quantidade
        );
    }

    await dbWrite(data);
    showToast('Devolução registrada com sucesso!');
    loadEmprestimos();
    updateStats();
    updateLivrosStats();
};

window.removeRow = async function (id) {
    if (!confirm('Remover este registro de empréstimo?')) return;
    const data = await dbRead();

    const emp = (data.emprestimos || []).find(e => e.id === id);
    if (emp && !emp.devolvido) {
        const livroIdx = (data.livros || []).findIndex(l =>
            l.titulo.toLowerCase() === emp.nomeLivro.toLowerCase()
        );
        if (livroIdx !== -1) {
            data.livros[livroIdx].disponiveis = Math.min(
                data.livros[livroIdx].disponiveis + 1,
                data.livros[livroIdx].quantidade
            );
        }
    }

    data.emprestimos = (data.emprestimos || []).filter(e => e.id !== id);
    await dbWrite(data);

    const row = document.getElementById(`row-${id}`);
    if (row) {
        row.style.opacity = '0';
        row.style.transition = 'opacity 0.3s';
        setTimeout(() => {
            row.remove();
            const tbody = document.getElementById('tbodyEmprestimos');
            if (tbody && tbody.children.length === 0) {
                tbody.innerHTML = `<tr id="emptyRow"><td colspan="7"><div class="empty-state"><i class="fas fa-book-open"></i><p>Nenhum empréstimo registrado ainda.</p></div></td></tr>`;
            }
        }, 300);
    }

    updateStats();
    updateLivrosStats();
    showToast('Registro removido.');
};

if (document.getElementById('tbodyEmprestimos')) loadEmprestimos();

// ===== INICIALIZAÇÃO =====
(async function init() {
    checkAuth();

    // Criar badge de sincronização
    if (!document.querySelector('.sync-badge') && !window.location.pathname.includes('login.html')) {
        const badge = document.createElement('div');
        badge.className = 'sync-badge';
        badge.innerHTML = `<span class="dot"></span><span class="sync-label">Sincronizado</span>`;
        document.body.appendChild(badge);
    }

    // Criar container de toasts
    if (!document.querySelector('.toast-container')) {
        const tc = document.createElement('div');
        tc.className = 'toast-container';
        document.body.appendChild(tc);
    }

    // Carregar dados da nuvem
    await dbRead();

    // Atualizar stats da home
    if (document.getElementById('livrosDisponiveis')) updateStats();

    // Sincronizar quando outra aba salvar dados
    window.addEventListener('storage', async (e) => {
        if (e.key === 'biblioteca-sync-ts') {
            _dbCache = null; // invalidar cache
            await dbRead();
            if (document.getElementById('livrosDisponiveis')) updateStats();
            if (document.getElementById('tbodyLivros')) loadLivros();
            if (document.getElementById('tbodyHistoricoAlunos')) loadHistoricoAlunos();
            if (document.getElementById('tbodyEmprestimos')) loadEmprestimos();
        }
    });
})();
