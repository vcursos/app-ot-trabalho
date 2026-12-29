let ordensTrabalho = JSON.parse(localStorage.getItem('ordensTrabalho')) || [];
let equipamentosTemp = []; // Array temporário para equipamentos antes de salvar OT
let adicionaisTemp = []; // Array temporário para adicionais antes de salvar OT
let materiaisEstoque = JSON.parse(localStorage.getItem('materiaisEstoque')) || []; // Almoxarifado: [{id, nome, quantidade}]
let materiaisTemp = []; // Array temporário de materiais usados na OT em edição/criação: [{materialId, nome, quantidade}]
window.fotosOTAtual = window.fotosOTAtual || []; // Fotos anexadas à OT em edição/criação (via Firebase Storage)

// ==================== ALMOXARIFADO (Materiais/Equipamentos em estoque) ====================
function salvarMateriaisEstoque() {
    localStorage.setItem('materiaisEstoque', JSON.stringify(materiaisEstoque));
    notificarMudancaParaSync('materiaisEstoque');
    if (typeof atualizarPainelInicial === 'function') atualizarPainelInicial();
}

// ==================== PAINEL INICIAL (resumo/lembrete antes de registrar a OT) ====================
const LIMITE_ESTOQUE_BAIXO = 2;

function limiteMinimoMaterial(m) {
    const n = parseFloat(m && m.minimo);
    return Number.isFinite(n) && n >= 0 ? n : LIMITE_ESTOQUE_BAIXO;
}

function atualizarPainelInicial() {
    const el = document.getElementById('painelInicialConteudo');
    if (!el) return;

    const hojeISO = getDataISO(new Date());
    const mesISO = hojeISO.slice(0, 7);
    const valor = ot => parseFloat(ot.valorServico) || 0;
    const pontos = ot => (parseFloat(ot.pontosServico) || 0) + (parseFloat(ot.pontosAdicional) || 0);
    const eur = n => `€ ${n.toFixed(2).replace('.', ',')}`;

    const otsDia = ordensTrabalho.filter(ot => getDataISO(ot.data) === hojeISO);
    const otsMes = ordensTrabalho.filter(ot => getDataISO(ot.data).slice(0, 7) === mesISO);
    // Pagamento incerto fica fora dos valores da tela inicial (pode nao ser pago)
    const incerta = ot => ot.pagamentoIncerto === true;
    const valorDia = otsDia.filter(ot => !incerta(ot)).reduce((s, ot) => s + valor(ot), 0);
    const valorMes = otsMes.filter(ot => !incerta(ot)).reduce((s, ot) => s + valor(ot), 0);
    const incertasMes = otsMes.filter(incerta);
    const valorIncertoMes = incertasMes.reduce((s, ot) => s + valor(ot), 0);
    const diasTrabalhados = new Set(otsMes.map(ot => getDataISO(ot.data))).size;
    const liquido = typeof aplicarDesconto === 'function' ? aplicarDesconto : (v => v);
    const descPct = typeof obterDescontoPercentual === 'function' ? obterDescontoPercentual() : 0;

    const cartao = (titulo, principal, detalhe, cor) => `
        <div style="flex:1; min-width:150px; background:${cor}; color:#fff; border-radius:10px; padding:12px;">
            <div style="font-size:12px; opacity:.9;">${titulo}</div>
            <div style="font-size:22px; font-weight:bold;">${principal}</div>
            ${detalhe ? `<div style="font-size:12px; opacity:.9;">${detalhe}</div>` : ''}
        </div>`;



    const itens = materiaisEstoque.slice().sort((a, b) => a.nome.localeCompare(b.nome));
    const qtd = m => parseFloat(m.quantidade) || 0;
    const zerados = itens.filter(m => qtd(m) <= 0);
    const baixos = itens.filter(m => qtd(m) > 0 && qtd(m) <= limiteMinimoMaterial(m));

    const alertas = [];
    if (!otsDia.length) alertas.push('📝 Nenhuma OT registada hoje ainda.');
    if (zerados.length) alertas.push(`⛔ Sem estoque: ${zerados.map(m => m.nome).join(', ')}`);
    if (baixos.length) alertas.push(`⚠️ Estoque baixo: ${baixos.map(m => `${m.nome} (${qtd(m)})`).join(', ')}`);

    const linhasMateriais = itens.length ? itens.map(m => {
        const q = qtd(m);
        const cor = q <= 0 ? '#e74c3c' : (q <= limiteMinimoMaterial(m) ? '#e67e22' : '#27ae60');
        const nSeriais = (m.seriais || []).length;
        return `<div style="display:flex; justify-content:space-between; gap:8px; padding:5px 0; border-bottom:1px solid #eee;">
            <span>${m.nome}${nSeriais ? ` <small style="color:#607d8b;">🔢 ${nSeriais} serial(is)</small>` : ''}</span>
            <strong style="color:${cor};">${q} ${m.unidade || 'un'}</strong>
        </div>`;
    }).join('') : '<p style="color:#607d8b; margin:0;">Nenhum material cadastrado. Adicione na aba 📦 Almoxarifado.</p>';

    el.innerHTML = `
        ${alertas.length ? `<div style="background:#fff8e1; border-left:4px solid #f39c12; padding:8px 12px; border-radius:6px; margin-bottom:10px; font-size:13px;">${alertas.join('<br>')}</div>` : ''}
        <div style="display:flex; gap:10px; flex-wrap:wrap; margin-bottom:12px;">
            ${cartao('OTs hoje', String(otsDia.length), '', 'linear-gradient(135deg,#3b82f6,#1d4ed8)')}
            ${cartao('OTs no mês', String(otsMes.length), '', 'linear-gradient(135deg,#8e44ad,#6c3483)')}
            ${cartao('Valor hoje', eur(liquido(valorDia)), `Bruto: ${eur(valorDia)}${descPct > 0 ? ` (−${descPct}% chefe)` : ''}`, 'linear-gradient(135deg,#16a085,#0e7a63)')}
            ${cartao('Valor no mês', eur(liquido(valorMes)), `Bruto: ${eur(valorMes)} • ${diasTrabalhados} dia(s) de trabalho`, 'linear-gradient(135deg,#e67e22,#ca6f1e)')}
        </div>
        ${incertasMes.length ? `<div style="color:#b71c1c; font-size:13px; font-weight:bold; margin:-4px 0 12px;">⚠️ Incertas (fora do total): ${incertasMes.length} ordem(ns) no mês · ${eur(valorIncertoMes)}</div>` : ''}
        <details open>
            <summary style="cursor:pointer; font-weight:bold; margin-bottom:6px;">📦 Meu material (${itens.length} tipo(s), ${itens.reduce((s, m) => s + qtd(m), 0)} un. no total)</summary>
            ${linhasMateriais}
        </details>`;
}

function parseSeriais(texto) {
    return [...new Set(String(texto || '').split(/[\n,;]+/).map(s => s.trim()).filter(Boolean))];
}

function adicionarMaterialEstoque() {
    const nomeEl = document.getElementById('almox-novo-nome');
    const unidadeEl = document.getElementById('almox-novo-unidade');
    const qtdEl = document.getElementById('almox-novo-quantidade');
    const seriaisEl = document.getElementById('almox-novo-seriais');
    if (!nomeEl) return;

    const nome = nomeEl.value.trim();
    const unidade = unidadeEl ? (unidadeEl.value.trim() || 'un') : 'un';
    let quantidade = parseFloat(qtdEl ? qtdEl.value : 0) || 0;
    const seriais = parseSeriais(seriaisEl ? seriaisEl.value : '');

    if (!nome) {
        alert('Digite o nome do material/equipamento!');
        return;
    }

    // Seriais são opcionais; sem quantidade informada, cada serial conta como 1 unidade
    if (!quantidade && seriais.length) quantidade = seriais.length;

    const minimoEl = document.getElementById('almox-novo-minimo');
    const minimoInformado = minimoEl && minimoEl.value !== '' ? parseFloat(minimoEl.value) : null;

    // Se já existe material com mesmo nome (case-insensitive), soma ao estoque existente
    const existente = materiaisEstoque.find(m => m.nome.toLowerCase() === nome.toLowerCase());
    if (existente) {
        existente.quantidade = (parseFloat(existente.quantidade) || 0) + quantidade;
        existente.seriais = [...new Set([...(existente.seriais || []), ...seriais])];
        if (minimoInformado !== null && minimoInformado >= 0) existente.minimo = minimoInformado;
    } else {
        materiaisEstoque.push({
            id: Date.now(),
            nome: nome,
            unidade: unidade,
            quantidade: quantidade,
            seriais: seriais,
            ...(minimoInformado !== null && minimoInformado >= 0 ? { minimo: minimoInformado } : {})
        });
    }

    salvarMateriaisEstoque();
    atualizarTabelaAlmoxarifado();
    popularSelectMateriaisOT();

    nomeEl.value = '';
    if (unidadeEl) unidadeEl.value = '';
    if (qtdEl) qtdEl.value = '';
    if (seriaisEl) seriaisEl.value = '';
    if (minimoEl) minimoEl.value = '';
}

// Leitor de código de barras: adiciona o serial lido ao campo de seriais do almoxarifado
function escanearSerialAlmoxarifado() {
    abrirScanner(codigo => {
        const el = document.getElementById('almox-novo-seriais');
        if (!el) return;
        const atuais = parseSeriais(el.value);
        if (!atuais.includes(codigo)) atuais.push(codigo);
        el.value = atuais.join('\n');
    });
}

// Escanear e adicionar direto ao almoxarifado, confirmando o material de cada serial lido
let ultimoMaterialScanId = null;

function iniciarScanAdicionarEstoque() {
    abrirScanner(codigo => {
        const lidoEm = Date.now();
        confirmarSerialLido(String(codigo).trim(), lidoEm);
    });
}

function sugerirMaterialPorSerial(serial) {
    const s = serial.toLowerCase();
    let melhor = null, melhorLen = 0;
    materiaisEstoque.forEach(m => (m.seriais || []).forEach(x => {
        const t = x.toLowerCase();
        let i = 0;
        while (i < s.length && i < t.length && s[i] === t[i]) i++;
        if (i > melhorLen) { melhorLen = i; melhor = m; }
    }));
    if (melhor && melhorLen >= 4) return melhor;
    return materiaisEstoque.find(m => m.id === ultimoMaterialScanId) || null;
}

function confirmarSerialLido(serial, lidoEm) {
    document.getElementById('popupSerialLido')?.remove();
    const reabrir = () => setTimeout(iniciarScanAdicionarEstoque, Math.max(300, 1700 - (Date.now() - lidoEm)));

    const duplicado = materiaisEstoque.find(m => (m.seriais || []).some(x => x.toLowerCase() === serial.toLowerCase()));
    if (duplicado) {
        alert(`O serial ${serial} já está no almoxarifado em "${duplicado.nome}".`);
        reabrir();
        return;
    }

    const sugerido = sugerirMaterialPorSerial(serial);
    const opcoes = materiaisEstoque.map(m => `<option value="${m.id}" ${sugerido && sugerido.id === m.id ? 'selected' : ''}>${m.nome}</option>`).join('');
    const overlay = document.createElement('div');
    overlay.id = 'popupSerialLido';
    overlay.style.cssText = 'position:fixed; inset:0; background:rgba(0,0,0,0.55); z-index:100000; display:flex; align-items:center; justify-content:center; padding:12px;';
    overlay.innerHTML = `
        <div style="background:#fff; border-radius:10px; padding:18px; max-width:380px; width:100%;">
            <h3 style="margin:0 0 4px;">📷 Serial lido</h3>
            <p style="margin:0 0 10px; font-size:16px; font-weight:bold; word-break:break-all;">${serial}</p>
            <label style="font-size:13px;">Que material é este?${sugerido ? ' (sugerido pelo padrão)' : ''}</label>
            <select id="scanMaterialSel" style="width:100%; margin-bottom:8px;">
                ${opcoes}
                <option value="__novo__" ${sugerido ? '' : 'selected'}>➕ Novo material…</option>
            </select>
            <input type="text" id="scanMaterialNovo" placeholder="Nome (Ex: Deco, Router...)" style="width:100%; margin-bottom:10px; display:none;">
            <div style="display:flex; flex-direction:column; gap:8px;">
                <button type="button" class="btn-primary" id="scanConfirmaProximo">✅ Confirmar e ler próximo</button>
                <div style="display:flex; gap:8px;">
                    <button type="button" class="btn-secondary" id="scanConfirmaFim" style="flex:1;">Confirmar e terminar</button>
                    <button type="button" class="btn-secondary" id="scanCancela">Cancelar</button>
                </div>
            </div>
        </div>`;
    document.body.appendChild(overlay);

    const sel = overlay.querySelector('#scanMaterialSel');
    const novo = overlay.querySelector('#scanMaterialNovo');
    const mostrarNovo = () => {
        novo.style.display = sel.value === '__novo__' ? 'block' : 'none';
        if (sel.value === '__novo__') novo.focus();
    };
    sel.addEventListener('change', mostrarNovo);
    mostrarNovo();

    const confirmar = proximo => {
        let material;
        if (sel.value === '__novo__') {
            const nome = novo.value.trim();
            if (!nome) { alert('Informe o nome do material!'); return; }
            material = materiaisEstoque.find(m => m.nome.toLowerCase() === nome.toLowerCase());
            if (!material) {
                material = { id: Date.now(), nome, unidade: 'un', quantidade: 0, seriais: [] };
                materiaisEstoque.push(material);
            }
        } else {
            material = materiaisEstoque.find(m => String(m.id) === sel.value);
        }
        if (!material) return;
        material.seriais = [...(material.seriais || []), serial];
        material.quantidade = (parseFloat(material.quantidade) || 0) + 1;
        ultimoMaterialScanId = material.id;
        salvarMateriaisEstoque();
        atualizarTabelaAlmoxarifado();
        popularSelectMateriaisOT();
        overlay.remove();
        if (proximo) reabrir();
    };
    overlay.querySelector('#scanConfirmaProximo').addEventListener('click', () => confirmar(true));
    overlay.querySelector('#scanConfirmaFim').addEventListener('click', () => confirmar(false));
    overlay.querySelector('#scanCancela').addEventListener('click', () => overlay.remove());
}

// Leitor de código de barras na OT: encontra o material pelo serial lido e preenche automaticamente
function escanearMaterialOT() {
    abrirScanner(codigo => {
        const lido = String(codigo).trim().toLowerCase();
        const material = materiaisEstoque.find(m => (m.seriais || []).some(s => s.toLowerCase() === lido));
        const busca = document.getElementById('buscarMaterialOT');
        if (!material) {
            if (busca) {
                busca.value = codigo;
                busca.dispatchEvent(new Event('input'));
            }
            alert(`Serial "${codigo}" não encontrado no almoxarifado.`);
            return;
        }
        const serial = material.seriais.find(s => s.toLowerCase() === lido);
        selecionarMaterialSugerido(material.id, serial);
    });
}

function editarSeriaisMaterialEstoque(id) {
    const item = materiaisEstoque.find(m => m.id === id);
    if (!item) return;
    const atuais = item.seriais || [];
    const texto = prompt(`Seriais disponíveis de "${item.nome}" (separe por vírgula). Remova ou adicione conforme necessário:`, atuais.join(', '));
    if (texto === null) return;
    const novos = parseSeriais(texto);
    // Seriais novos entram no estoque; seriais removidos saem dele
    const delta = novos.length - atuais.length;
    item.seriais = novos;
    item.quantidade = Math.max(0, (parseFloat(item.quantidade) || 0) + delta);
    salvarMateriaisEstoque();
    atualizarTabelaAlmoxarifado();
    popularSelectMateriaisOT();
}

function removerMaterialEstoque(id) {
    if (!confirm('Remover este material do almoxarifado? Isso não afeta OTs já registradas.')) return;
    materiaisEstoque = materiaisEstoque.filter(m => m.id !== id);
    salvarMateriaisEstoque();
    atualizarTabelaAlmoxarifado();
    popularSelectMateriaisOT();
}

function ajustarEstoqueMaterial(id, delta) {
    const item = materiaisEstoque.find(m => m.id === id);
    if (!item) return;
    const novaQtd = (parseFloat(item.quantidade) || 0) + delta;
    item.quantidade = novaQtd < 0 ? 0 : novaQtd;
    salvarMateriaisEstoque();
    atualizarTabelaAlmoxarifado();
    popularSelectMateriaisOT();
}

function editarQuantidadeMaterialEstoque(id) {
    const item = materiaisEstoque.find(m => m.id === id);
    if (!item) return;
    const novaQtdStr = prompt(`Nova quantidade em estoque para "${item.nome}":`, item.quantidade);
    if (novaQtdStr === null) return;
    const novaQtd = parseFloat(novaQtdStr);
    if (isNaN(novaQtd) || novaQtd < 0) {
        alert('Quantidade inválida!');
        return;
    }
    item.quantidade = novaQtd;
    salvarMateriaisEstoque();
    atualizarTabelaAlmoxarifado();
    popularSelectMateriaisOT();
}

function editarMinimoMaterialEstoque(id) {
    const item = materiaisEstoque.find(m => m.id === id);
    if (!item) return;
    const texto = prompt(`Estoque mínimo de "${item.nome}" (avisa na tela inicial quando chegar a este valor). Deixe em branco para usar o padrão (${LIMITE_ESTOQUE_BAIXO}):`, item.minimo ?? '');
    if (texto === null) return;
    if (texto.trim() === '') {
        delete item.minimo;
    } else {
        const n = parseFloat(texto.replace(',', '.'));
        if (isNaN(n) || n < 0) {
            alert('Valor inválido!');
            return;
        }
        item.minimo = n;
    }
    salvarMateriaisEstoque();
    atualizarTabelaAlmoxarifado();
}

// Histórico: lista as OTs em que o material (ou algum serial dele) foi usado
function obterHistoricoMaterial(material) {
    const historico = [];
    ordensTrabalho.forEach(ot => {
        (ot.materiaisUsados || []).forEach(mu => {
            const mesmo = mu.materialId === material.id || (mu.nome || '').toLowerCase() === (material.nome || '').toLowerCase();
            if (mesmo) historico.push({ ot, uso: mu });
        });
    });
    return historico.sort((a, b) => new Date(b.ot.data) - new Date(a.ot.data));
}

function abrirHistoricoMaterial(id) {
    const material = materiaisEstoque.find(m => m.id === id);
    if (!material) return;
    document.getElementById('popupHistoricoMaterial')?.remove();

    const historico = obterHistoricoMaterial(material);
    const total = historico.reduce((s, h) => s + (parseFloat(h.uso.quantidade) || 0), 0);
    const linhas = historico.length ? historico.map(({ ot, uso }) => `
        <div style="padding:7px 0; border-bottom:1px solid #eee; font-size:13px;">
            <div style="display:flex; justify-content:space-between; gap:8px;">
                <strong>${new Date(ot.data).toLocaleDateString('pt-BR')} • OT ${ot.numeroOT || '-'}</strong>
                <span>${parseFloat(uso.quantidade) || 0} ${material.unidade || 'un'}</span>
            </div>
            <div style="color:#607d8b;">${ot.tipologia || formatarTipoTrabalho(ot.tipoTrabalho) || ''}${(uso.seriais && uso.seriais.length) ? `<br>🔢 ${uso.seriais.join(', ')}` : ''}</div>
        </div>`).join('') : '<p style="color:#607d8b;">Este material ainda não foi usado em nenhuma OT.</p>';

    const overlay = document.createElement('div');
    overlay.id = 'popupHistoricoMaterial';
    overlay.style.cssText = 'position:fixed; inset:0; background:rgba(0,0,0,0.55); z-index:10000; display:flex; align-items:center; justify-content:center; padding:12px;';
    overlay.innerHTML = `
        <div style="background:#fff; border-radius:10px; padding:18px; max-width:440px; width:100%; max-height:80vh; display:flex; flex-direction:column;">
            <h3 style="margin:0 0 4px;">📜 Histórico — ${material.nome}</h3>
            <p style="margin:0 0 8px; color:#607d8b; font-size:13px;">${historico.length} uso(s) • ${total} ${material.unidade || 'un'} no total • estoque atual: ${parseFloat(material.quantidade) || 0}</p>
            <div style="overflow-y:auto; flex:1;">${linhas}</div>
            <button type="button" class="btn-secondary" style="margin-top:10px;" id="fecharHistoricoMaterial">Fechar</button>
        </div>`;
    document.body.appendChild(overlay);
    overlay.querySelector('#fecharHistoricoMaterial').addEventListener('click', () => overlay.remove());
    overlay.addEventListener('click', e => { if (e.target === overlay) overlay.remove(); });
}

function atualizarTabelaAlmoxarifado() {
    const corpo = document.getElementById('corpoTabelaAlmoxarifado');
    if (!corpo) return;

    if (materiaisEstoque.length === 0) {
        corpo.innerHTML = '<tr class="empty-state"><td colspan="4">Nenhum material cadastrado no almoxarifado</td></tr>';
        return;
    }

    const listaOrdenada = [...materiaisEstoque].sort((a, b) => a.nome.localeCompare(b.nome));

    corpo.innerHTML = listaOrdenada.map(m => {
        const qtd = parseFloat(m.quantidade) || 0;
        const minimo = limiteMinimoMaterial(m);
        const cor = qtd <= 0 ? '#e74c3c' : (qtd <= minimo ? '#e67e22' : '#27ae60');
        const aviso = qtd <= 0 ? ' ⛔' : (qtd <= minimo ? ' ⚠️' : '');
        return `
        <tr>
            <td>${m.nome}${(m.seriais && m.seriais.length) ? `<br><small style="color:#607d8b;">🔢 ${m.seriais.length} serial(is): ${m.seriais.join(', ')}</small>` : ''}<br><small style="color:#90a4ae;">mínimo: ${minimo}${m.minimo === undefined ? ' (padrão)' : ''}</small></td>
            <td>${m.unidade || 'un'}</td>
            <td style="font-weight:bold; color:${cor};">${qtd}${aviso}</td>
            <td>
                <button type="button" class="btn-small" onclick="abrirHistoricoMaterial(${m.id})" title="Histórico de uso">📜</button>
                <button type="button" class="btn-small" onclick="editarMinimoMaterialEstoque(${m.id})" title="Estoque mínimo">🔔</button>
                <button type="button" class="btn-small" onclick="editarSeriaisMaterialEstoque(${m.id})" title="Seriais">🔢</button>
                <button type="button" class="btn-small" onclick="ajustarEstoqueMaterial(${m.id}, 1)" title="Adicionar 1">➕</button>
                <button type="button" class="btn-small" onclick="ajustarEstoqueMaterial(${m.id}, -1)" title="Retirar 1">➖</button>
                <button type="button" class="btn-small" onclick="editarQuantidadeMaterialEstoque(${m.id})" title="Definir quantidade">✏️</button>
                <button type="button" class="btn-small" style="background:#e74c3c; color:#fff;" onclick="removerMaterialEstoque(${m.id})" title="Excluir">🗑️</button>
            </td>
        </tr>`;
    }).join('');
}

// Popula o select de materiais no formulário de OT com os itens do almoxarifado
function popularSelectMateriaisOT() {
    const select = document.getElementById('materialSelecionado');
    if (!select) return;
    const valorAtual = select.value;
    select.innerHTML = '<option value="">Selecione um material...</option>' +
        materiaisEstoque
            .slice()
            .sort((a, b) => a.nome.localeCompare(b.nome))
            .map(m => `<option value="${m.id}">${m.nome} (${m.unidade || 'un'}) — estoque: ${parseFloat(m.quantidade) || 0}</option>`)
            .join('');
    if (valorAtual) select.value = valorAtual;
}

// ==================== BUSCA/AUTOCOMPLETE DE MATERIAL (por qualquer parte do texto) ====================
function filtrarMateriaisEstoque(termo) {
    const t = (termo || '').trim().toLowerCase();
    if (!t) return [];
    const resultados = [];
    materiaisEstoque.forEach(m => {
        if ((m.nome || '').toLowerCase().includes(t)) resultados.push({ material: m, serial: '' });
        (m.seriais || []).filter(s => s.toLowerCase().includes(t))
            .forEach(s => resultados.push({ material: m, serial: s }));
    });
    return resultados.sort((a, b) => a.material.nome.localeCompare(b.material.nome) || a.serial.localeCompare(b.serial));
}

function renderSugestoesMaterial(lista) {
    const box = document.getElementById('sugestoesMaterial');
    if (!box) return;

    if (!lista.length) {
        box.innerHTML = '<div class="autocomplete-empty">Nenhum material ou serial encontrado</div>';
        box.style.display = 'block';
        return;
    }

    box.innerHTML = lista.map(({ material: m, serial }) => `
        <div class="autocomplete-item" data-id="${m.id}" data-serial="${serial.replace(/"/g, '&quot;')}">
            <span>${serial ? '🔢' : '🧰'} ${m.nome}${serial ? ` — S/N ${serial}` : ''}</span>
            <span class="ac-badge">${m.unidade || 'un'} • estoque: ${parseFloat(m.quantidade) || 0}</span>
        </div>
    `).join('');
    box.style.display = 'block';

    box.querySelectorAll('.autocomplete-item[data-id]').forEach(item => {
        item.addEventListener('mousedown', function(e) {
            e.preventDefault(); // evita o blur fechar a lista antes do clique registrar
            const id = parseInt(this.getAttribute('data-id'), 10);
            selecionarMaterialSugerido(id, this.getAttribute('data-serial') || '');
        });
    });
}

function adicionarMaterialDireto(material, serial, quantidade) {
    if (serial && materiaisTemp.some(m => (m.seriais || []).includes(serial))) {
        alert('Este serial já foi adicionado à OT!');
        return;
    }
    materiaisTemp.push({
        materialId: material.id,
        nome: material.nome,
        quantidade: serial ? 1 : quantidade,
        seriais: serial ? [serial] : []
    });
    atualizarListaMateriaisOT();
}

// Ao escolher um material: serial específico entra direto; sem serial, abre o pop-up de quantidade
function selecionarMaterialSugerido(materialId, serial = '') {
    const material = materiaisEstoque.find(m => m.id === materialId);
    if (!material) return;
    const busca = document.getElementById('buscarMaterialOT');
    const box = document.getElementById('sugestoesMaterial');
    if (box) { box.style.display = 'none'; box.innerHTML = ''; }
    if (busca) busca.value = '';

    if (serial) {
        adicionarMaterialDireto(material, serial, 1);
        return;
    }
    abrirPopupQuantidadeMaterial(material);
}

function abrirPopupQuantidadeMaterial(material) {
    document.getElementById('popupQuantidadeMaterial')?.remove();
    const usados = new Set(materiaisTemp.flatMap(m => m.seriais || []));
    const seriais = (material.seriais || []).filter(s => !usados.has(s));

    const overlay = document.createElement('div');
    overlay.id = 'popupQuantidadeMaterial';
    overlay.style.cssText = 'position:fixed; inset:0; background:rgba(0,0,0,0.55); z-index:10000; display:flex; align-items:center; justify-content:center; padding:12px;';
    overlay.innerHTML = `
        <div style="background:#fff; border-radius:10px; padding:18px; max-width:360px; width:100%;">
            <h3 style="margin:0 0 4px;">🧰 ${material.nome}</h3>
            <p style="margin:0 0 10px; color:#607d8b; font-size:13px;">Estoque: ${parseFloat(material.quantidade) || 0} ${material.unidade || 'un'}</p>
            <label style="font-size:13px;">Quantidade</label>
            <input type="number" id="popupQtdMaterial" value="1" min="0.01" step="0.01" style="width:100%; margin-bottom:10px; font-size:18px;">
            ${seriais.length ? `<label style="font-size:13px;">Serial (opcional)</label>
            <select id="popupSerialMaterial" style="width:100%; margin-bottom:10px;"><option value="">Sem serial</option>${seriais.map(s => `<option value="${s}">${s}</option>`).join('')}</select>` : ''}
            <div style="display:flex; gap:8px;">
                <button type="button" id="popupAddMaterial" class="btn-primary" style="flex:1;">Adicionar</button>
                <button type="button" id="popupCancelMaterial" class="btn-secondary">Cancelar</button>
            </div>
        </div>`;
    document.body.appendChild(overlay);

    const qtdEl = overlay.querySelector('#popupQtdMaterial');
    qtdEl.focus();
    qtdEl.select();

    const adicionar = () => {
        const serialEl = overlay.querySelector('#popupSerialMaterial');
        const quantidade = parseFloat(qtdEl.value) || 0;
        const serial = serialEl ? serialEl.value : '';
        if (!serial && quantidade <= 0) {
            alert('Informe uma quantidade válida!');
            return;
        }
        adicionarMaterialDireto(material, serial, quantidade);
        overlay.remove();
    };
    overlay.querySelector('#popupAddMaterial').addEventListener('click', adicionar);
    overlay.querySelector('#popupCancelMaterial').addEventListener('click', () => overlay.remove());
    overlay.addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); adicionar(); }
        if (e.key === 'Escape') overlay.remove();
    });
}

function inicializarBuscaMaterial() {
    const busca = document.getElementById('buscarMaterialOT');
    const box = document.getElementById('sugestoesMaterial');
    const select = document.getElementById('materialSelecionado');
    if (!busca || !box) return;

    busca.addEventListener('input', function() {
        // Ao digitar manualmente, invalida a seleção anterior até o usuário escolher de novo
        if (select) select.value = '';
        const termo = this.value;
        if (!termo.trim()) {
            box.style.display = 'none';
            box.innerHTML = '';
            return;
        }
        renderSugestoesMaterial(filtrarMateriaisEstoque(termo));
    });

    busca.addEventListener('focus', function() {
        if (this.value.trim()) renderSugestoesMaterial(filtrarMateriaisEstoque(this.value));
    });

    busca.addEventListener('blur', function() {
        setTimeout(() => { box.style.display = 'none'; }, 150);
    });

    busca.addEventListener('keydown', function(e) {
        if (e.key === 'Escape') box.style.display = 'none';
    });
}

function removerMaterialDaOT(index) {
    materiaisTemp.splice(index, 1);
    atualizarListaMateriaisOT();
}

function atualizarListaMateriaisOT() {
    const lista = document.getElementById('listaMateriaisOT');
    const msgVazio = document.getElementById('msgMateriaisVazio');
    if (!lista) return;

    lista.innerHTML = '';

    if (materiaisTemp.length === 0) {
        if (msgVazio) msgVazio.style.display = 'block';
        return;
    } else {
        if (msgVazio) msgVazio.style.display = 'none';
    }

    lista.innerHTML = materiaisTemp.map((m, index) => `
        <div style="display: inline-flex; align-items: center; gap: 5px; padding: 5px 10px; background: #16a085; color: white; border-radius: 5px; margin: 2px; font-size: 12px;">
            <span>🧰 ${m.nome}: ${m.quantidade}${(m.seriais && m.seriais.length) ? ` (S/N: ${m.seriais.join(', ')})` : ''}</span>
            <button type="button" onclick="removerMaterialDaOT(${index})" style="background: rgba(255,255,255,0.3); color: white; border: none; padding: 2px 6px; border-radius: 3px; cursor: pointer; font-weight: bold;">✕</button>
        </div>
    `).join('');
}

// Dá baixa no estoque conforme materiais usados numa OT
function baixarEstoqueMateriais(materiaisUsados) {
    if (!materiaisUsados || materiaisUsados.length === 0) return;
    materiaisUsados.forEach(mu => {
        const item = materiaisEstoque.find(m => m.id === mu.materialId);
        if (item) {
            const novaQtd = (parseFloat(item.quantidade) || 0) - (parseFloat(mu.quantidade) || 0);
            item.quantidade = novaQtd < 0 ? 0 : novaQtd;
            if (mu.seriais && mu.seriais.length) {
                item.seriais = (item.seriais || []).filter(s => !mu.seriais.includes(s));
            }
        }
    });
    salvarMateriaisEstoque();
}

// Devolve ao estoque materiais previamente usados (usado ao editar/excluir uma OT)
function devolverEstoqueMateriais(materiaisUsados) {
    if (!materiaisUsados || materiaisUsados.length === 0) return;
    materiaisUsados.forEach(mu => {
        const item = materiaisEstoque.find(m => m.id === mu.materialId);
        if (item) {
            item.quantidade = (parseFloat(item.quantidade) || 0) + (parseFloat(mu.quantidade) || 0);
            if (mu.seriais && mu.seriais.length) {
                item.seriais = [...new Set([...(item.seriais || []), ...mu.seriais])];
            }
        }
    });
    salvarMateriaisEstoque();
}

// ==================== RELATÓRIO DIÁRIO DE MATERIAIS/OTs ====================
function obterOTsDoDia(dataISO) {
    if (!dataISO) return [];
    return ordensTrabalho.filter(ot => getDataISO(ot.data) === dataISO);
}

function gerarRelatorioDia() {
    const dataEl = document.getElementById('relatorioDiaData');
    const dataISO = dataEl ? dataEl.value : getHojeISO();
    if (!dataISO) {
        alert('Selecione uma data para gerar o relatório!');
        return;
    }

    const otsDoDia = obterOTsDoDia(dataISO);
    const container = document.getElementById('relatorioDiaResultado');
    const btnPdf = document.getElementById('btnBaixarRelatorioDia');
    if (!container) return;

    if (otsDoDia.length === 0) {
        container.innerHTML = '<p style="color:#888; padding:10px;">Nenhuma ordem de trabalho registrada nesta data.</p>';
        if (btnPdf) btnPdf.style.display = 'none';
        return;
    }

    // Agregar materiais usados no dia (soma por material)
    const agregadoMateriais = new Map();
    let totalValorDia = 0;

    const linhasOT = otsDoDia.map(ot => {
        if (ot.pagamentoIncerto !== true) totalValorDia += parseFloat(ot.valorServico) || 0;

        const materiais = ot.materiaisUsados || [];
        const materiaisTexto = materiais.length > 0
            ? materiais.map(m => `${m.nome}: ${m.quantidade} ${m.unidade}`).join(', ')
            : '-';

        materiais.forEach(m => {
            const chave = m.nome + '|' + m.unidade;
            const atual = agregadoMateriais.get(chave) || { nome: m.nome, unidade: m.unidade, quantidade: 0 };
            atual.quantidade += (parseFloat(m.quantidade) || 0);
            agregadoMateriais.set(chave, atual);
        });

        const equipamentosTexto = (ot.equipamentos && ot.equipamentos.length > 0)
            ? ot.equipamentos.map(eq => typeof eq === 'string' ? eq : (eq.mac || '')).filter(Boolean).join(', ')
            : '-';

        return `
        <tr>
            <td>${ot.numeroOT || '-'}${ot.pagamentoIncerto === true ? ' <span style="background:#d32f2f;color:#fff;padding:2px 6px;border-radius:4px;font-size:10px;">⚠️ INCERTA</span>' : ''}</td>
            <td>${formatarTipoTrabalho(ot.tipoTrabalho) || '-'}</td>
            <td>${equipamentosTexto}</td>
            <td>${materiaisTexto}</td>
            <td>€ ${(parseFloat(ot.valorServico) || 0).toFixed(2)}</td>
        </tr>`;
    }).join('');

    const linhasMateriaisAgregados = Array.from(agregadoMateriais.values())
        .sort((a, b) => a.nome.localeCompare(b.nome))
        .map(m => `<tr><td>${m.nome}</td><td style="font-weight:bold;">${m.quantidade}</td></tr>`)
        .join('');

    container.innerHTML = `
        <h3 style="margin-top:16px;">Ordens de Trabalho de ${dataISO.split('-').reverse().join('/')}</h3>
        <div class="table-responsive">
            <table class="acomp-results-table">
                <thead>
                    <tr><th>OT</th><th>Tipo</th><th>Equipamentos</th><th>Materiais Usados</th><th>Valor</th></tr>
                </thead>
                <tbody>${linhasOT}</tbody>
            </table>
        </div>
        <h3 style="margin-top:16px;">Total de Materiais Usados no Dia</h3>
        <div class="table-responsive">
            <table class="acomp-results-table">
                <thead><tr><th>Material</th><th>Quantidade Total</th></tr></thead>
                <tbody>${linhasMateriaisAgregados || '<tr><td colspan="2">Nenhum material registrado neste dia</td></tr>'}</tbody>
            </table>
        </div>
        <p style="margin-top:12px; font-weight:bold; color:#27ae60;">Total do Dia: € ${totalValorDia.toFixed(2)} (${otsDoDia.length} OT${otsDoDia.length > 1 ? 's' : ''})</p>
        ${(() => { const inc = otsDoDia.filter(ot => ot.pagamentoIncerto === true); return inc.length ? `<p style="margin-top:4px; font-weight:bold; color:#b71c1c;">⚠️ Incertas (fora do total): ${inc.length} ordem(ns) · € ${inc.reduce((s, ot) => s + (parseFloat(ot.valorServico) || 0), 0).toFixed(2)}</p>` : ''; })()}
    `;

    if (btnPdf) btnPdf.style.display = 'inline-block';
}

function baixarRelatorioDiaPDF() {
    const dataEl = document.getElementById('relatorioDiaData');
    const dataISO = dataEl ? dataEl.value : getHojeISO();
    const otsDoDia = obterOTsDoDia(dataISO);

    if (otsDoDia.length === 0) {
        alert('Nenhuma OT para gerar PDF nesta data. Clique em "Gerar Relatório" primeiro.');
        return;
    }

    const { jsPDF } = window.jspdf;
    const doc = new jsPDF('landscape');
    const temAutoTable = garantirAutoTablePronto(doc);

    const dataFormatada = dataISO.split('-').reverse().join('/');

    doc.setFontSize(18);
    doc.text('Relatório Diário de Ordens e Materiais', 14, 20);
    doc.setFontSize(11);
    doc.text(`Data: ${dataFormatada}`, 14, 28);

    const agregadoMateriais = new Map();
    let totalValorDia = 0;

    const tableData = otsDoDia.map(ot => {
        if (ot.pagamentoIncerto !== true) totalValorDia += parseFloat(ot.valorServico) || 0;
        const materiais = ot.materiaisUsados || [];
        materiais.forEach(m => {
            const chave = m.nome + '|' + m.unidade;
            const atual = agregadoMateriais.get(chave) || { nome: m.nome, unidade: m.unidade, quantidade: 0 };
            atual.quantidade += (parseFloat(m.quantidade) || 0);
            agregadoMateriais.set(chave, atual);
        });
        const materiaisTexto = materiais.length > 0
            ? normalizarTextoPDF(materiais.map(m => `${m.nome}: ${m.quantidade} ${m.unidade}`).join(', '))
            : '-';
        const equipamentosTexto = (ot.equipamentos && ot.equipamentos.length > 0)
            ? normalizarTextoPDF(ot.equipamentos.map(eq => typeof eq === 'string' ? eq : (eq.mac || '')).filter(Boolean).join(', '))
            : '-';
        return [
            (ot.numeroOT || '-') + (ot.pagamentoIncerto === true ? ' ⚠️ INCERTA' : ''),
            normalizarTextoPDF(formatarTipoTrabalho(ot.tipoTrabalho)) || '-',
            equipamentosTexto,
            materiaisTexto,
            formatarEuroPDF(ot.valorServico)
        ];
    });

    let finalY = 34;

    if (temAutoTable) {
        doc.autoTable({
            startY: finalY,
            head: [['OT', 'Tipo', 'Equipamentos', 'Materiais Usados', 'Valor']],
            body: tableData,
            styles: { fontSize: 9 },
            headStyles: { fillColor: [22, 160, 133] }
        });
        finalY = doc.lastAutoTable.finalY + 8;
    } else {
        doc.setFontSize(9);
        tableData.forEach(row => {
            doc.text(row.join(' | '), 14, finalY);
            finalY += 6;
        });
        finalY += 6;
    }

    const materiaisData = Array.from(agregadoMateriais.values())
        .sort((a, b) => a.nome.localeCompare(b.nome))
        .map(m => [m.nome, String(m.quantidade)]);

    doc.setFontSize(13);
    doc.setFont(undefined, 'bold');
    doc.text('Total de Materiais Usados no Dia', 14, finalY);
    doc.setFont(undefined, 'normal');
    finalY += 4;

    if (temAutoTable && materiaisData.length > 0) {
        doc.autoTable({
            startY: finalY + 2,
            head: [['Material', 'Quantidade Total']],
            body: materiaisData,
            styles: { fontSize: 9 },
            headStyles: { fillColor: [39, 174, 96] }
        });
        finalY = doc.lastAutoTable.finalY + 8;
    } else if (materiaisData.length > 0) {
        doc.setFontSize(9);
        materiaisData.forEach(row => {
            doc.text(row.join(' | '), 14, finalY + 6);
            finalY += 6;
        });
        finalY += 6;
    } else {
        doc.setFontSize(10);
        doc.text('Nenhum material registrado neste dia.', 14, finalY + 6);
        finalY += 10;
    }

    doc.setFontSize(13);
    doc.setFont(undefined, 'bold');
    doc.text(`TOTAL DO DIA: € ${totalValorDia.toFixed(2)} (${otsDoDia.length} OT${otsDoDia.length > 1 ? 's' : ''})`, 14, finalY + 6);
    const incertasDia = otsDoDia.filter(ot => ot.pagamentoIncerto === true);
    if (incertasDia.length > 0) {
        doc.setFontSize(11);
        doc.setTextColor(183, 28, 28);
        doc.text(`⚠️ Incertas (fora do total): ${incertasDia.length} ordem(ns) · € ${incertasDia.reduce((s, ot) => s + (parseFloat(ot.valorServico) || 0), 0).toFixed(2)}`, 14, finalY + 13);
        doc.setTextColor(33, 33, 33);
    }

    doc.save(`relatorio-dia-${dataISO}.pdf`);
}

// ==================== SINCRONIZAÇÃO (Firebase opcional) ====================
// Opção 2: sincronizar desktop <-> mobile via Firestore.
// Mantém localStorage como fonte offline. Quando Firebase está configurado,
// enviamos mudanças e aplicamos mudanças remotas em tempo real.
window.__firebaseSync = null;

function atualizarUIStatusSync(msg) {
    try {
        const el = document.getElementById('syncStatus');
        if (!el) return;
        el.textContent = msg || '';
    } catch {}
}

function setAuthPanelsVisibilidade({ mostrarAuthPanel } = {}) {
    try {
        const authPanel = document.getElementById('syncAuthPanel');
        if (authPanel && typeof mostrarAuthPanel === 'boolean') {
            authPanel.style.display = mostrarAuthPanel ? 'flex' : 'none';
        }
    } catch {}
}

function setBotaoSairVisivel(visivel) {
    try {
        const el = document.getElementById('btnSyncSair');
        if (el) el.style.display = visivel ? 'inline-flex' : 'none';
    } catch {}
}

function setBotaoForcarSyncVisivel(visivel) {
    try {
        const el = document.getElementById('btnSyncForcar');
        if (el) el.style.display = visivel ? 'inline-flex' : 'none';
    } catch {}
}

function setBotaoSalvarVisivel(visivel) {
    try {
        const el = document.getElementById('btnSyncSalvar');
        if (el) el.style.display = visivel ? 'inline-flex' : 'none';
    } catch {}
}

// Salvar dados agora (manual ou auto-save)
window.salvarAgora = async function(silencioso = false) {
    try {
        if (window.__firebaseSync && typeof window.__firebaseSync.pushLocal === 'function') {
            const uid = window.__firebaseSync.getUserInfo?.()?.uid;
            if (!uid) {
                if (!silencioso) alert('Precisa de estar com sessão iniciada (Google) para guardar na nuvem.');
                return;
            }
            const btn = document.getElementById('btnSyncSalvar');
            if (btn) { btn.textContent = '⏳ A guardar...'; btn.disabled = true; }
            await window.__firebaseSync.pushLocal('manual-save');
            if (btn) { btn.textContent = '✅ Guardado!'; btn.disabled = false; }
            setTimeout(() => { if (btn) btn.textContent = '💾 Salvar'; }, 2000);
            if (!silencioso) atualizarUIStatusSync('✅ Dados guardados na nuvem');
        } else {
            if (!silencioso) alert('Sincronização não disponível. Os dados estão guardados localmente.');
        }
    } catch (e) {
        console.error('Erro ao guardar:', e);
        const btn = document.getElementById('btnSyncSalvar');
        if (btn) { btn.textContent = '💾 Salvar'; btn.disabled = false; }
    }
};

function setBotoesEntrarVisiveis(visivel) {
    try {
        const ids = ['btnSyncGoogle'];
        ids.forEach(id => {
            const el = document.getElementById(id);
            if (!el) return;
            const isInput = el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT';
            el.style.display = visivel ? (isInput ? 'inline-block' : 'inline-flex') : 'none';
        });
    } catch {}
}

function setGoogleControlVisivel(visivel) {
    try {
        const el = document.getElementById('btnSyncGoogle');
        if (el) el.style.display = visivel ? 'inline-flex' : 'none';
    } catch {}
}

function aplicarUIPosLogin() {
    // Garantia extra para PWA mobile: aplica o estado visual logo após autenticar.
    try {
        setBotoesEntrarVisiveis(false);
        setGoogleControlVisivel(false);
        setBotaoSairVisivel(true);
        setBotaoForcarSyncVisivel(true);
        setBotaoSalvarVisivel(true);
    } catch {}
}

function setBotoesAuthHabilitados(habilitar) {
    try {
        const ids = [
            'btnSyncGoogle',
            'btnSyncSair',
        ];
        ids.forEach(id => {
            const el = document.getElementById(id);
            if (el) el.disabled = !habilitar;
        });
    } catch {}
}

function mostrarPromptLoginSeNecessario() {
    try {
        const jaMostrou = localStorage.getItem('syncLoginPromptMostrado') === '1';
        if (jaMostrou) return;
        localStorage.setItem('syncLoginPromptMostrado', '1');

        // Mostra um aviso leve só na primeira vez
        setTimeout(() => {
            alert('Para sincronizar entre celular e desktop, faça login (Google ou Email).\n\nSe preferir, você pode usar sem login (fica salvo só neste aparelho).');
        }, 1200);
    } catch {}
}

// ==== FUNÇÕES GLOBAIS (UI de autenticação do Sync) ====
// Agora: somente Google + Sair.
try { console.log('[sync-ui] handlers carregados (Google-only)'); } catch {}

async function garantirSyncPronto() {
    // __firebaseSync é sempre criado no DOMContentLoaded (iniciarSyncFirebase).
    // Aguardar até estar pronto (máx 6 s) sem usar import() dinâmico,
    // que falha em alguns Android WebViews com "Unexpected reserved word".
    for (let i = 0; i < 60; i++) {
        if (window.__firebaseSync) return window.__firebaseSync;
        await new Promise(r => setTimeout(r, 100));
    }
    throw new Error('Sync não inicializado. Tente recarregar a página.');
}

window.syncEntrarGoogle = async function() {
    try {
        try { console.log('[sync-ui] clique Google'); } catch {}
        atualizarUIStatusSync('Sync: iniciando...');
        const sync = await garantirSyncPronto();
        await sync.entrarGoogle();
        aplicarUIPosLogin();
    } catch (e) {
        console.error(e);
        const msg = String(e?.message || e);
        const code = e?.code ? String(e.code) : '';
        let dica = '';
        if (code.includes('auth/unauthorized-domain') || msg.toLowerCase().includes('unauthorized')) {
            dica = '\n\nDica: No Firebase Console → Authentication → Settings → Authorized domains, adicione seu domínio do GitHub Pages (ex.: vcursos.github.io).';
        } else if (code.includes('auth/operation-not-allowed')) {
            dica = '\n\nDica: No Firebase Console → Authentication → Sign-in method, habilite o provedor Google.';
        } else if (code.includes('auth/popup-blocked') || msg.toLowerCase().includes('popup')) {
            dica = '\n\nDica: Pop-up bloqueado. O app vai tentar entrar por redirecionamento. Se não abrir, desative bloqueador de pop-up.';
        }
        alert('Falha ao entrar com Google: ' + (code ? code + ' | ' : '') + msg + dica);
    }
};


window.syncSair = async function() {
    try {
        try { console.log('[sync-ui] clique Sair'); } catch {}
        // Forçar UI de "deslogado" imediatamente (sem esperar callbacks)
        setBotoesEntrarVisiveis(true);
        setGoogleControlVisivel(true);
        setBotaoSairVisivel(false);
        setBotaoForcarSyncVisivel(false);
        setBotaoSalvarVisivel(false);
        atualizarUIStatusSync('Sync: a sair...');
        // Limpar cache local de sessão imediatamente
        try { localStorage.removeItem('__syncSessionUid'); localStorage.removeItem('__syncSessionEmail'); } catch {}

        const sync = window.__firebaseSync;
        if (!sync) {
            atualizarUIStatusSync('Sync: desligado (sem login)');
            return;
        }
        await sync.sair();
        atualizarUIStatusSync('Sync: desligado (sem login)');
    } catch (e) {
        console.error(e);
        alert('Falha ao sair: ' + (e?.message || e));
    }
};

window.syncForcarAgora = async function() {
    try {
        atualizarUIStatusSync('Sync: forçando...');
        const sync = await garantirSyncPronto();
        if (typeof sync.forceSync === 'function') {
            await sync.forceSync('ui');
        } else {
            // fallback antigo
            await sync.pushLocal?.('manual');
        }
    } catch (e) {
        console.error(e);
        alert('Falha ao forçar sync: ' + (e?.message || e));
    }
};

// Auto-sync leve: a cada 10 minutos, puxa/envia dados se estiver logado.
// Não mostra alertas e não bloqueia o usuário.
(function iniciarAutoSync10min() {
    const INTERVAL_MS = 10 * 60 * 1000;
    let rodando = false;

    async function tick() {
        try {
            if (rodando) return;
            if (!navigator.onLine) return;
            const sync = window.__firebaseSync;
            if (!sync || !sync.getUserInfo) return;
            const info = sync.getUserInfo();
            if (!info?.uid) return;

            rodando = true;
            // Usar forceSync para garantir pull+push.
            if (typeof sync.forceSync === 'function') {
                await sync.forceSync('auto');
            } else if (typeof sync.pushLocal === 'function') {
                await sync.pushLocal('auto');
            }
        } catch {
            // silencioso
        } finally {
            rodando = false;
        }
    }

    // Primeira tentativa pouco depois de carregar (ajuda PWA pós-login)
    setTimeout(tick, 2500);
    // Repetição a cada 10 minutos
    setInterval(tick, INTERVAL_MS);
})();

function notificarMudancaParaSync(motivo) {
    // Registar já o salvamento local por enviar, mesmo sem sessão/rede,
    // para o remoto velho não o sobrescrever ao reabrir a app.
    try {
        localStorage.setItem('__syncLocalUpdatedAt', new Date().toISOString());
        localStorage.setItem('__syncDirty', '1');
    } catch {}
    try {
        if (window.__firebaseSync && typeof window.__firebaseSync.pushLocal === 'function') {
            window.__firebaseSync.pushLocal(motivo || 'change');
        }
    } catch (e) {
        console.warn('Falha ao notificar sync:', e);
    }
}

// ==================== HISTÓRICO (ARQUIVO MENSAL) ====================
// Mantém todos os meses armazenados para consulta futura.
// Estrutura: { 'YYYY-MM': [ots...] }
let historicoOTPorMes = JSON.parse(localStorage.getItem('historicoOTPorMes')) || {};

function getMesAnoFromISODate(isoDateOrDateTime) {
    const d = new Date(isoDateOrDateTime);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function salvarHistoricoOT() {
    localStorage.setItem('historicoOTPorMes', JSON.stringify(historicoOTPorMes));
    notificarMudancaParaSync('historicoOTPorMes');
}

function garantirOTNoHistorico(ot) {
    if (!ot || !ot.data) return;
    const mesAno = getMesAnoFromISODate(ot.data);
    if (!historicoOTPorMes[mesAno]) historicoOTPorMes[mesAno] = [];
    // Evitar duplicar por id
    if (!historicoOTPorMes[mesAno].some(x => x && x.id === ot.id)) {
        historicoOTPorMes[mesAno].push(ot);
    }
}

function sincronizarHistoricoComOTsAtuais() {
    try {
        // Só guardar/notificar sync se algo mudou mesmo. Guardar sempre ao
        // abrir marcava este aparelho como "alterado agora" (dirty+carimbo),
        // o que bloqueava o pull e empurrava a cópia velha deste aparelho
        // por cima dos dados novos do outro aparelho.
        const antes = JSON.stringify(historicoOTPorMes);
        ordensTrabalho.forEach(garantirOTNoHistorico);
        if (JSON.stringify(historicoOTPorMes) !== antes) salvarHistoricoOT();
    } catch (e) {
        console.warn('Falha ao sincronizar histórico:', e);
    }
}

function obterOTsDoMes(mesAno) {
    // Preferir histórico, mas SEMPRE filtrar contra ordensTrabalho atual.
    // Isso garante que qualquer OT apagada não volte a aparecer no PDF,
    // mesmo que por algum motivo tenha ficado “presa” no histórico.
    const doHistorico = (historicoOTPorMes && historicoOTPorMes[mesAno]) ? historicoOTPorMes[mesAno] : [];
    const doAtual = ordensTrabalho.filter(ot => getMesAnoFromISODate(ot.data) === mesAno);

    // Se existir histórico, usa ele como base (mantém meses antigos), mas remove ids que não existem mais.
    if (doHistorico.length > 0) {
        const idsAtuais = new Set((ordensTrabalho || []).map(ot => ot && ot.id).filter(Boolean));
        return doHistorico.filter(ot => ot && idsAtuais.has(ot.id));
    }

    return doAtual;
}

// Controle de prémio festivo por dia (aplicar no máximo 1x por data)
// Estrutura: { 'YYYY-MM-DD': { valor: number, aplicadoEm: ISOString } }
let premiosFestivosPorDia = JSON.parse(localStorage.getItem('premiosFestivosPorDia')) || {};

function getDataISO(isoStringOrDate) {
    // Retorna YYYY-MM-DD baseado na data LOCAL do dispositivo (não UTC)
    const d = isoStringOrDate ? new Date(isoStringOrDate) : new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

function getMesAtualISO() {
    // Retorna YYYY-MM do mês atual
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    return `${y}-${m}`;
}

function formatarDataBRFromISODate(isoDate) {
    // isoDate: 'YYYY-MM-DD'
    if (!isoDate) return '-';
    const d = new Date(isoDate + 'T00:00:00');
    return d.toLocaleDateString('pt-BR');
}

function obterHoraAtualHHMM() {
    const agora = new Date();
    const hh = String(agora.getHours()).padStart(2, '0');
    const mm = String(agora.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
}

function atualizarCampoHoraForaHora(preencherAtual = false) {
    const check = document.getElementById('otForaHora');
    const wrapper = document.getElementById('campoHoraForaHoraWrapper');
    const inputHora = document.getElementById('horaForaHora');
    if (!wrapper || !inputHora) return;

    const marcado = !!(check && check.checked);
    wrapper.style.display = marcado ? 'block' : 'none';

    if (marcado) {
        if (preencherAtual || !String(inputHora.value || '').trim()) {
            inputHora.value = obterHoraAtualHHMM();
        }
    } else {
        inputHora.value = '';
    }
}

function definirHoraForaHoraAtual() {
    const inputHora = document.getElementById('horaForaHora');
    if (!inputHora) return;
    inputHora.value = obterHoraAtualHHMM();
}

function salvarPremiosFestivosPorDia() {
    localStorage.setItem('premiosFestivosPorDia', JSON.stringify(premiosFestivosPorDia));
    notificarMudancaParaSync('premiosFestivosPorDia');
}

function premioJaAplicadoNoDia(dataISO) {
    return !!(premiosFestivosPorDia && premiosFestivosPorDia[dataISO] && (parseFloat(premiosFestivosPorDia[dataISO].valor) || 0) > 0);
}

function getPremioRegistradoNoDia(dataISO) {
    if (!premiosFestivosPorDia || !premiosFestivosPorDia[dataISO]) return 0;
    return parseFloat(premiosFestivosPorDia[dataISO].valor) || 0;
}

function setPremioNoDiaSeMaior(dataISO, valor, aplicadoEm) {
    if (!dataISO) return;
    const atual = getPremioRegistradoNoDia(dataISO);
    const novo = parseFloat(valor) || 0;
    if (novo <= 0) return;
    if (!premiosFestivosPorDia[dataISO] || novo > atual) {
        premiosFestivosPorDia[dataISO] = {
            valor: novo,
            aplicadoEm: aplicadoEm || new Date().toISOString()
        };
        salvarPremiosFestivosPorDia();
    }
}

function atualizarUIFestivoPorDia() {
    const checkboxSabado = document.getElementById('otSabado');
    const checkboxDomingo = document.getElementById('otDomingo');
    const checkboxFestivo = document.getElementById('otFestivo');
    const checkboxPremioFestivo = document.getElementById('otPremioFestivo');
    const checkboxForaHora = document.getElementById('otForaHora');
    const previewEl = document.getElementById('previewPremios');
    const badgeSabado = document.getElementById('badgeSabado');
    const badgeDomingo = document.getElementById('badgeDomingo');
    const badgeFestivo = document.getElementById('badgeFestivo');
    const badgeBonus = document.getElementById('badgeBonus');
    const badgeForaHora = document.getElementById('badgeForaHora');
    const checkboxIncerta = document.getElementById('otPagamentoIncerto');
    const badgeIncerta = document.getElementById('badgeIncerta');
    if (badgeIncerta) badgeIncerta.style.display = (checkboxIncerta && checkboxIncerta.checked) ? 'inline' : 'none';

    const mult = typeof obterMultiplicadores === 'function' ? obterMultiplicadores() : { premioSabado: 0, premioDomingo: 0, premioFestivo: 0, bonusOTForaHora: 0, bonusOTForaHoraTipo: 'valor' };
    
    // Considera a data selecionada no formulário (se existir)
    const dataFormEl = document.getElementById('dataOT');
    const dataBase = (dataFormEl && dataFormEl.value) ? (dataFormEl.value + 'T00:00:00') : null;
    const hojeISO = getDataISO(dataBase);
    const jaAplicado = premioJaAplicadoNoDia(hojeISO);
    const emEdicao = !!otEmEdicao;
    const bloquearPremioDia = jaAplicado && !emEdicao;

    // O bônus "Fora de Hora" é por OT — nunca é bloqueado pelo prémio diário
    if (checkboxForaHora) checkboxForaHora.disabled = false;
    if (badgeForaHora) badgeForaHora.style.display = (checkboxForaHora && checkboxForaHora.checked) ? 'inline' : 'none';
    if (badgeBonus) badgeBonus.style.display = (checkboxPremioFestivo && checkboxPremioFestivo.checked) ? 'inline' : 'none';
    atualizarCampoHoraForaHora(!!(checkboxForaHora && checkboxForaHora.checked));

    // Desabilitar checkboxes de prémio diário se já foi aplicado prémio hoje
    if (bloquearPremioDia) {
        if (checkboxSabado) { checkboxSabado.checked = false; checkboxSabado.disabled = true; }
        if (checkboxDomingo) { checkboxDomingo.checked = false; checkboxDomingo.disabled = true; }
        if (checkboxFestivo) { checkboxFestivo.checked = false; checkboxFestivo.disabled = true; }
        if (checkboxPremioFestivo) { checkboxPremioFestivo.checked = false; checkboxPremioFestivo.disabled = true; }
        if (badgeSabado) badgeSabado.style.display = 'none';
        if (badgeDomingo) badgeDomingo.style.display = 'none';
        if (badgeFestivo) badgeFestivo.style.display = 'none';
        if (badgeBonus) badgeBonus.style.display = 'none';
        if (previewEl) {
            const val = parseFloat(premiosFestivosPorDia[hojeISO]?.valor) || 0;
            const bfh = parseFloat(mult.bonusOTForaHora) || 0;
            const bfhTipo = mult.bonusOTForaHoraTipo || 'valor';
            const bfhLabel = bfh > 0
                ? ` | ⏱️ Fora Hora: ${bfhTipo === 'valor' ? '€' + bfh.toFixed(2) : (bfhTipo === 'percentagem' ? bfh + '%' : bfh + 'x')} (por OT)`
                : '';
            previewEl.innerHTML = `<span style="color:#ff9800;">⚠️ Prémio €${val.toFixed(2)} já aplicado em ${formatarDataBRFromISODate(hojeISO)}</span>${bfhLabel}`;
        }
    } else {
        if (checkboxSabado) checkboxSabado.disabled = false;
        if (checkboxDomingo) checkboxDomingo.disabled = false;
        if (checkboxFestivo) checkboxFestivo.disabled = false;
        if (checkboxPremioFestivo) {
            // Permitir que o operador marque manualmente o Bônus.
            // Apenas bloquear quando o prémio do dia já foi aplicado (bloquearPremioDia).
            checkboxPremioFestivo.disabled = bloquearPremioDia;
            // Se habilitado, manter estado do checkbox (não forçar desmarcar)
        }
        // Mostrar/ocultar o painel de opções do bônus quando o checkbox estiver marcado
        const bonusOpcoesWrapper = document.getElementById('bonusOpcoesWrapper');
        const bonusTipoEl = document.getElementById('bonusTipo');
        const bonusValorEl = document.getElementById('bonusValor');
        const bonusUnidadeLabel = document.getElementById('bonusUnidadeLabel');
        if (bonusOpcoesWrapper) {
            const mostrar = !!(checkboxPremioFestivo && checkboxPremioFestivo.checked);
            bonusOpcoesWrapper.style.display = mostrar ? 'block' : 'none';
            // Atualizar label de unidade conforme o tipo selecionado
            if (bonusUnidadeLabel && bonusTipoEl) {
                const tipo = bonusTipoEl.value;
                if (tipo === 'percentual') bonusUnidadeLabel.textContent = '%';
                else if (tipo === 'valor') bonusUnidadeLabel.textContent = '€';
                else if (tipo === 'multiplicador') bonusUnidadeLabel.textContent = 'x';
            }
            // Atualizar preview calculado do bônus se os campos existirem
            const previewBonusCalculado = document.getElementById('previewBonusCalculado');
            if (previewBonusCalculado && bonusTipoEl && bonusValorEl) {
                const val = parseFloat(bonusValorEl.value) || 0;
                if (val > 0 && checkboxPremioFestivo && checkboxPremioFestivo.checked) {
                    const tipo = bonusTipoEl.value;
                    let texto = '';
                    if (tipo === 'valor') texto = `Bônus: €${val.toFixed(2)} (adicionado)`;
                    else if (tipo === 'percentual') texto = `Bônus: ${val}% do valor (calculado no total)`;
                    else texto = `Bônus: x${val} do valor`;
                    previewBonusCalculado.innerHTML = texto;
                } else {
                    previewBonusCalculado.innerHTML = '';
                }
            }
        }
        if (previewEl) {
            const sab = parseFloat(mult.premioSabado) || 0;
            const dom = parseFloat(mult.premioDomingo) || 0;
            const fest = parseFloat(mult.premioFestivo) || 0;
            const bfh = parseFloat(mult.bonusOTForaHora) || 0;
            const bfhTipo = mult.bonusOTForaHoraTipo || 'valor';
            const bfhLabel = bfh > 0
                ? ` | ⏱️ Fora Hora: ${bfhTipo === 'valor' ? '€' + bfh.toFixed(2) : (bfhTipo === 'percentagem' ? bfh + '%' : bfh + 'x')}`
                : '';
            previewEl.innerHTML = `Valores: Sáb €${sab.toFixed(2)} | Dom €${dom.toFixed(2)} | Bônus €${fest.toFixed(2)}${bfhLabel}`;
        }
    }
}

// ── Registar callbacks de sync NO TOPO (fora do DOMContentLoaded) ────────────
// O módulo syncFirebase.js (type="module") aguarda window.__syncCallbacks.
// Tem de existir ANTES do módulo correr — não pode estar dentro do DOMContentLoaded
// porque a ordem de execução entre módulos e DOMContentLoaded é imprevisível.
window.__syncCallbacks = {
    onRemoteApplied: () => {
        try {
            ordensTrabalho = JSON.parse(localStorage.getItem('ordensTrabalho')) || [];
            historicoOTPorMes = JSON.parse(localStorage.getItem('historicoOTPorMes')) || {};
            premiosFestivosPorDia = JSON.parse(localStorage.getItem('premiosFestivosPorDia')) || {};
            materiaisEstoque = JSON.parse(localStorage.getItem('materiaisEstoque')) || [];
            registrosLogistica = JSON.parse(localStorage.getItem('registrosLogistica')) || [];
            registroDiaAtual = JSON.parse(localStorage.getItem('registroDiaAtual')) || null;
        } catch {}
        try {
            atualizarTabela();
            atualizarResumos();
            atualizarUIFestivoPorDia();
            if (typeof atualizarTabelaLogistica === 'function') atualizarTabelaLogistica(typeof obterMesFiltroLogisticaAtual === 'function' ? obterMesFiltroLogisticaAtual() : null);
            if (typeof popularSelectsServicos === 'function') popularSelectsServicos();
            if (typeof recarregarServicos === 'function') recarregarServicos();
            // Recarregar tipos de trabalho e serviços após sync remoto
            if (typeof carregarTiposTrabalho === 'function') carregarTiposTrabalho();
            if (typeof popularTodosServicos === 'function') popularTodosServicos();
        } catch {}
    },
    onStatus: (st) => {
        if (!st || !st.state) return;
        if (st.state === 'not-configured') {
            atualizarUIStatusSync('Sync: desativado (Firebase não configurado)');
            setBotoesAuthHabilitados(true);
            return;
        }
        if (st.state === 'logged-out') {
            if (!st.explicit) {
                const hasCached = !!localStorage.getItem('__syncSessionUid');
                if (hasCached) return;
            }
            try { localStorage.removeItem('__syncSessionUid'); localStorage.removeItem('__syncSessionEmail'); } catch {}
            atualizarUIStatusSync('Sync: desligado (sem login)');
            setBotoesAuthHabilitados(true);
            setAuthPanelsVisibilidade({ mostrarAuthPanel: true });
            setBotoesEntrarVisiveis(true);
            setGoogleControlVisivel(true);
            setBotaoSairVisivel(false);
            setBotaoForcarSyncVisivel(false);
            setBotaoSalvarVisivel(false);
            return;
        }
        if (st.state === 'ready') {
            const email = st.email ? ` | ${st.email}` : '';
            const label = st.fromCache ? '🔄 A verificar sessão...' : `✅ Sync ativo${email}`;
            atualizarUIStatusSync(label);
            setBotoesAuthHabilitados(true);
            setAuthPanelsVisibilidade({ mostrarAuthPanel: true });
            setBotoesEntrarVisiveis(false);
            setGoogleControlVisivel(false);
            setBotaoSairVisivel(true);
            setBotaoForcarSyncVisivel(true);
            setBotaoSalvarVisivel(true);
            return;
        }
        if (st.state === 'syncing') {
            atualizarUIStatusSync('🔄 Sincronizando...');
            return;
        }
        if (st.state === 'pushed' || st.state === 'sync-ok') {
            atualizarUIStatusSync('✅ Sync: ok');
            return;
        }
        if (st.state === 'remote-applied') {
            atualizarUIStatusSync('✅ Dados restaurados');
            return;
        }
        if (String(st.state).includes('error')) {
            atualizarUIStatusSync('⚠️ Sync: erro (ver console)');
            setBotoesAuthHabilitados(true);
            return;
        }
    }
};
// ─────────────────────────────────────────────────────────────────────────────

// Inicialização
document.addEventListener('DOMContentLoaded', function() {
    // Não bloquear os botões de login: se ficarem "disabled", o clique não dispara.
    // O fluxo de sync já lida com init sob demanda.
    setBotoesAuthHabilitados(true);

    // ── Restaurar UI de sessão imediatamente (evitar flash "deslogado") ──────
    // Antes do Firebase carregar (~1-3s), mostrar já o estado logado se existia sessão.
    try {
        const cachedUid = localStorage.getItem('__syncSessionUid');
        const cachedEmail = localStorage.getItem('__syncSessionEmail') || '';
        if (cachedUid) {
            setBotoesEntrarVisiveis(false);
            setGoogleControlVisivel(false);
            setBotaoSairVisivel(true);
            setBotaoForcarSyncVisivel(true);
            setBotaoSalvarVisivel(true);
            atualizarUIStatusSync(`🔄 A verificar sessão...`);
        }
    } catch {}
    // ─────────────────────────────────────────────────────────────────────────

    popularTodosServicos();
    popularAdicionais();
    carregarTiposTrabalho();
    atualizarTabela();
    atualizarResumos();
    definirDataAtual();
    atualizarListaEquipamentos();
    carregarConfiguracaoVeiculo();
    atualizarTabelaAlmoxarifado();
    popularSelectMateriaisOT();
    atualizarListaMateriaisOT();
    inicializarBuscaMaterial();
    inicializarBuscaEquipamento();

    // Data da OT: sempre sincronizar com a data do dispositivo
    sincronizarDataOTComDispositivo();

    // Garantir que meses anteriores seguem armazenados
    sincronizarHistoricoComOTsAtuais();

    // Festivo: atualizar estado (1x por dia)
    atualizarUIFestivoPorDia();
    
    // Listener para atualizar valor quando serviço for selecionado
    document.getElementById('tipoServico').addEventListener('change', atualizarValorServico);

    // Evitar que a tecla Enter em campos de texto submeta o formulário automaticamente
    // (ex: leitor de código de barras que envia Enter no final da leitura)
    const formOT = document.getElementById('formOT');
    if (formOT) {
        formOT.addEventListener('keydown', function(e) {
            if (e.key === 'Enter' && e.target.tagName !== 'TEXTAREA' && e.target.tagName !== 'BUTTON') {
                e.preventDefault();
            }
        });
    }
}); // fim DOMContentLoaded


function getHojeISO() {
    return getDataISO(new Date());
}

function sincronizarDataOTComDispositivo() {
    const campo = document.getElementById('dataOT');
    if (!campo) return;

    // Preencher SEMPRE com hoje ao iniciar (não apenas se vazio)
    // Assim fica sincronizado com o dispositivo ao abrir o formulário
    campo.value = getHojeISO();

    // Bloquear datas futuras (data do dispositivo é o máximo)
    campo.max = getHojeISO();

    // Reaplicar estado do festivo quando mudar a data
    // Permite datas retroativas: só bloqueia datas futuras
    campo.addEventListener('change', function() {
        const hojeAgora = getHojeISO();
        if (campo.value && campo.value > hojeAgora) {
            campo.value = hojeAgora;
        }
        campo.max = hojeAgora;
        atualizarUIFestivoPorDia();
    });

    // Se virar o dia com o app aberto, atualiza apenas o atributo max.
    // NÃO sobrescreve o valor — o utilizador pode estar a preencher uma data retroativa.
    setInterval(function() {
        const hojeAgora = getHojeISO();
        if (campo.max !== hojeAgora) campo.max = hojeAgora;
        // Só preenche se o campo estiver mesmo vazio
        if (!campo.value) {
            campo.value = hojeAgora;
            atualizarUIFestivoPorDia();
        }
    }, 60 * 1000);
}

// ==================== CONFIGURAÇÃO DO VEÍCULO ====================
function salvarConfiguracaoVeiculo() {
    const consumoInformado = parseFloat(document.getElementById('consumoCarro').value);
    const config = {
        modelo: document.getElementById('modeloCarro').value || '',
        consumo: (consumoInformado > 0) ? consumoInformado : 0
    };
    localStorage.setItem('configuracaoVeiculo', JSON.stringify(config));
    notificarMudancaParaSync('configuracaoVeiculo');
}

function carregarConfiguracaoVeiculo() {
    const config = localStorage.getItem('configuracaoVeiculo');
    if (config) {
        const dados = JSON.parse(config);
        if (document.getElementById('modeloCarro')) {
            document.getElementById('modeloCarro').value = dados.modelo || '';
        }
        if (document.getElementById('consumoCarro')) {
            document.getElementById('consumoCarro').value = (parseFloat(dados.consumo) > 0) ? dados.consumo : '';
        }
    } else {
        // Sem valor padrão: utilizador deve configurar o consumo
        if (document.getElementById('consumoCarro')) {
            document.getElementById('consumoCarro').value = '';
        }
    }
}

function obterConsumoConfigurado() {
    const config = localStorage.getItem('configuracaoVeiculo');
    if (config) {
        const dados = JSON.parse(config);
        return parseFloat(dados.consumo) || 0;
    }
    return 0;
}

function obterModeloVeiculoConfigurado() {
    const config = localStorage.getItem('configuracaoVeiculo');
    if (config) {
        const dados = JSON.parse(config);
        return dados.modelo || '';
    }
    return '';
}

// Adicionar equipamento à lista temporária
function adicionarEquipamento() {
    const codigo = document.getElementById('macEquipamento').value.trim();
    
    if (!codigo) {
        alert('Digite ou escaneie o código de barras do equipamento!');
        return;
    }
    
    // Adicionar ao array temporário (só o código, sem tipo)
    equipamentosTemp.push(codigo);
    
    // Atualizar visualização
    atualizarListaEquipamentos();
    
    // Limpar campo
    document.getElementById('macEquipamento').value = '';
}

// Atualizar visualização da lista de equipamentos
function atualizarListaEquipamentos() {
    const lista = document.getElementById('listaEquipamentos');
    const msgVazio = document.getElementById('msgEquipamentosVazio');
    
    if (!lista) return;
    
    // Limpa sempre o container antes de renderizar
    lista.innerHTML = '';

    if (equipamentosTemp.length === 0) {
        if (msgVazio) msgVazio.style.display = 'block';
        return;
    } else {
        if (msgVazio) msgVazio.style.display = 'none';
    }

    lista.innerHTML = equipamentosTemp.map((codigo, index) => `
        <div style="display: inline-flex; align-items: center; gap: 5px; padding: 5px 10px; background: #667eea; color: white; border-radius: 5px; margin: 2px; font-size: 12px;">
            <span>📦 ${codigo}</span>
            <button type="button" onclick="removerEquipamento(${index})" style="background: rgba(255,255,255,0.3); color: white; border: none; padding: 2px 6px; border-radius: 3px; cursor: pointer; font-weight: bold;">✕</button>
        </div>
    `).join('');
}

// Remover equipamento da lista
function removerEquipamento(index) {
    equipamentosTemp.splice(index, 1);
    atualizarListaEquipamentos();
}

// ==================== BUSCA/AUTOCOMPLETE DE EQUIPAMENTO (por qualquer parte do código) ====================
function obterHistoricoEquipamentos() {
    const set = new Set();
    ordensTrabalho.forEach(ot => {
        (ot.equipamentos || []).forEach(codigo => {
            if (codigo) set.add(codigo);
        });
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
}

function filtrarHistoricoEquipamentos(termo) {
    const t = (termo || '').trim().toLowerCase();
    if (!t) return [];
    return obterHistoricoEquipamentos()
        .filter(codigo => codigo.toLowerCase().includes(t))
        .slice(0, 30);
}

function renderSugestoesEquipamento(lista) {
    const box = document.getElementById('sugestoesEquipamento');
    if (!box) return;

    if (!lista.length) {
        box.style.display = 'none';
        box.innerHTML = '';
        return;
    }

    box.innerHTML = lista.map(codigo => `
        <div class="autocomplete-item" data-codigo="${codigo}">
            <span>📦 ${codigo}</span>
            <span class="ac-badge">já usado</span>
        </div>
    `).join('');
    box.style.display = 'block';

    box.querySelectorAll('.autocomplete-item[data-codigo]').forEach(item => {
        item.addEventListener('mousedown', function(e) {
            e.preventDefault();
            const codigo = this.getAttribute('data-codigo');
            const input = document.getElementById('macEquipamento');
            if (input) {
                input.value = codigo;
                input.focus();
            }
            box.style.display = 'none';
            box.innerHTML = '';
        });
    });
}

function inicializarBuscaEquipamento() {
    const input = document.getElementById('macEquipamento');
    const box = document.getElementById('sugestoesEquipamento');
    if (!input || !box) return;

    input.addEventListener('input', function() {
        const termo = this.value;
        if (!termo.trim()) {
            box.style.display = 'none';
            box.innerHTML = '';
            return;
        }
        renderSugestoesEquipamento(filtrarHistoricoEquipamentos(termo));
    });

    input.addEventListener('focus', function() {
        if (this.value.trim()) renderSugestoesEquipamento(filtrarHistoricoEquipamentos(this.value));
    });

    input.addEventListener('blur', function() {
        setTimeout(() => { box.style.display = 'none'; }, 150);
    });

    input.addEventListener('keydown', function(e) {
        if (e.key === 'Escape') box.style.display = 'none';
    });
}

// ==================== ADICIONAIS MÚLTIPLOS ====================

// Adicionar adicional à lista
function adicionarAdicional() {
    const select = document.getElementById('adicionalServico');
    const valorSelecionado = select.value;
    
    if (!valorSelecionado) {
        alert('Selecione um adicional para adicionar.');
        return;
    }
    
    try {
        const adicionalInfo = JSON.parse(valorSelecionado);
        
        adicionaisTemp.push(adicionalInfo);
        atualizarListaAdicionais();
        calcularValorTotal();
        
        // Resetar o select
        select.value = '';
    } catch (e) {
        console.error('Erro ao adicionar adicional:', e);
        alert('Erro ao processar adicional.');
    }
}

// Atualizar visualização da lista de adicionais
function atualizarListaAdicionais() {
    const lista = document.getElementById('listaAdicionais');
    const valorAdicionalEl = document.getElementById('valorAdicional');
    
    if (!lista) return;
    
    if (adicionaisTemp.length === 0) {
        lista.innerHTML = '<span style="color: #999; font-size: 12px;">Nenhum adicional selecionado</span>';
        if (valorAdicionalEl) valorAdicionalEl.value = '0.00';
        return;
    }
    
    // Calcular valor total dos adicionais
    const valorTotal = adicionaisTemp.reduce((sum, a) => sum + (parseFloat(a.valor) || 0), 0);
    if (valorAdicionalEl) valorAdicionalEl.value = valorTotal.toFixed(2);
    
    lista.innerHTML = adicionaisTemp.map((adicional, index) => `
        <div style="display: inline-flex; align-items: center; gap: 5px; padding: 5px 10px; background: #9c27b0; color: white; border-radius: 5px; margin: 2px; font-size: 12px;">
            <span>➕ ${adicional.item} (€${(adicional.valor || 0).toFixed(2)})</span>
            <button type="button" onclick="removerAdicional(${index})" style="background: rgba(255,255,255,0.3); color: white; border: none; padding: 2px 6px; border-radius: 3px; cursor: pointer; font-weight: bold;">✕</button>
        </div>
    `).join('');
}

// Remover adicional da lista
function removerAdicional(index) {
    adicionaisTemp.splice(index, 1);
    atualizarListaAdicionais();
    calcularValorTotal();
}

// Obter texto dos adicionais para exibição
function getAdicionaisTexto() {
    if (adicionaisTemp.length === 0) return '-';
    return adicionaisTemp.map(a => a.item).join(', ');
}

// Obter valor total dos adicionais
function getValorTotalAdicionais() {
    return adicionaisTemp.reduce((sum, a) => sum + (parseFloat(a.valor) || 0), 0);
}

// Obter pontos total dos adicionais
function getPontosTotalAdicionais() {
    return adicionaisTemp.reduce((sum, a) => sum + (parseFloat(a.pontos) || 0), 0);
}

function definirDataAtual() {
    const hoje = new Date();
    const mes = String(hoje.getMonth() + 1).padStart(2, '0');
    const ano = hoje.getFullYear();
    document.getElementById('filtroMes').value = `${ano}-${mes}`;
}

// ==================== CONFIRMAÇÃO DE MATERIAIS NA INSTALAÇÃO ====================
let materiaisConfirmadosParaOT = false;

function otEhInstalacao() {
    const tipo = document.getElementById('tipoTrabalho')?.value || '';
    const categoria = (document.getElementById('categoriaServico')?.value || '').toLowerCase();
    return tipo === 'instalacao' || categoria.includes('instal');
}

function abrirModalMateriaisInstalacao() {
    document.getElementById('modalMateriaisOT')?.remove();

    const ehEquipamentoPadrao = (m) => /\b(router|ont)\b/i.test(m.nome || '');
    const itens = materiaisEstoque
        .slice()
        .sort((a, b) => (ehEquipamentoPadrao(b) - ehEquipamentoPadrao(a)) || a.nome.localeCompare(b.nome));

    const linhas = itens.length ? itens.map(m => {
        const sugerido = ehEquipamentoPadrao(m);
        return `
        <label style="display:flex; align-items:center; gap:8px; padding:6px 0; border-bottom:1px solid #eee;">
            <input type="checkbox" class="chk-mat-ot" data-id="${m.id}" ${sugerido ? 'checked' : ''}>
            <span style="flex:1;">${m.nome} <small style="color:#607d8b;">(estoque: ${parseFloat(m.quantidade) || 0} ${m.unidade || 'un'})</small></span>
            ${(m.seriais && m.seriais.length) ? `<select class="serial-mat-ot" data-id="${m.id}" style="max-width:130px;"><option value="">Sem serial</option>${m.seriais.map(s => `<option value="${s}">${s}</option>`).join('')}</select>` : ''}
            <input type="number" class="qtd-mat-ot" data-id="${m.id}" value="1" min="0.01" step="0.01" style="width:70px;">
        </label>`;
    }).join('') : '<p style="color:#607d8b;">Nenhum material cadastrado no Almoxarifado.</p>';

    const overlay = document.createElement('div');
    overlay.id = 'modalMateriaisOT';
    overlay.style.cssText = 'position:fixed; inset:0; background:rgba(0,0,0,0.55); z-index:10000; display:flex; align-items:center; justify-content:center; padding:12px;';
    overlay.innerHTML = `
        <div style="background:#fff; border-radius:10px; padding:18px; max-width:480px; width:100%; max-height:85vh; display:flex; flex-direction:column;">
            <h3 style="margin:0 0 6px;">🧰 Materiais usados na instalação</h3>
            <p style="margin:0 0 10px; color:#607d8b; font-size:13px;">Selecione o que foi usado. Será descontado do Almoxarifado ao registrar a OT.</p>
            <div style="overflow-y:auto; flex:1;">${linhas}</div>
            <div style="display:flex; gap:8px; margin-top:14px; flex-wrap:wrap;">
                <button type="button" id="btnConfirmarMateriaisOT" class="btn-primary" style="flex:1;">✅ Confirmar e registrar OT</button>
                <button type="button" id="btnSemMateriaisOT" class="btn-secondary" style="flex:1;">Registrar sem materiais</button>
                <button type="button" id="btnCancelarMateriaisOT" class="btn-secondary">Cancelar</button>
            </div>
        </div>`;
    document.body.appendChild(overlay);

    const fechar = () => overlay.remove();
    const registrar = () => {
        fechar();
        materiaisConfirmadosParaOT = true;
        document.getElementById('formOT').requestSubmit();
    };

    overlay.querySelector('#btnConfirmarMateriaisOT').addEventListener('click', () => {
        const escolhidos = [];
        overlay.querySelectorAll('.chk-mat-ot:checked').forEach(chk => {
            const id = parseInt(chk.dataset.id, 10);
            const material = materiaisEstoque.find(m => m.id === id);
            const qtd = parseFloat(overlay.querySelector(`.qtd-mat-ot[data-id="${id}"]`).value) || 0;
            const serialEl = overlay.querySelector(`.serial-mat-ot[data-id="${id}"]`);
            const serial = serialEl ? serialEl.value : '';
            if (material && (qtd > 0 || serial)) {
                escolhidos.push({ materialId: id, nome: material.nome, quantidade: serial ? 1 : qtd, seriais: serial ? [serial] : [] });
            }
        });
        materiaisTemp = escolhidos;
        atualizarListaMateriaisOT();
        registrar();
    });
    overlay.querySelector('#btnSemMateriaisOT').addEventListener('click', registrar);
    overlay.querySelector('#btnCancelarMateriaisOT').addEventListener('click', fechar);
}

// Formulário
document.getElementById('formOT').addEventListener('submit', function(e) {
    e.preventDefault();
    
    const numeroOT = document.getElementById('numeroOT').value;
    const tipoServico = document.getElementById('tipoServico').value;
    
    // Validação básica - pelo menos OT ou Serviço deve estar preenchido
    if (!numeroOT && !tipoServico) {
        alert('Preencha pelo menos o Número da OT ou o Tipo de Serviço!');
        return;
    }

    // Instalação nova sem materiais informados: pedir confirmação (pode registrar sem materiais)
    if (!materiaisConfirmadosParaOT && !otEmEdicao && materiaisTemp.length === 0 && otEhInstalacao()) {
        abrirModalMateriaisInstalacao();
        return;
    }
    materiaisConfirmadosParaOT = false;
    
    let servicoInfo = null;
    if (tipoServico) {
        try {
            servicoInfo = JSON.parse(tipoServico);
        } catch (e) {
            servicoInfo = getServicoInfo(tipoServico);
        }
    }
    
    const categoriaSelecionada = document.getElementById('categoriaServico').value;
    
    // Usar múltiplos adicionais
    const valorAdicionalBase = getValorTotalAdicionais();
    const pontosAdicionalBase = getPontosTotalAdicionais();
    const adicionaisTexto = getAdicionaisTexto();
    
    // Obter multiplicador selecionado
    const multiplicadorEl = document.getElementById('multiplicadorServico');
    const tipoMultiplicador = multiplicadorEl ? multiplicadorEl.value : 'normal';
    const mult = obterMultiplicadores();
    const valorMultiplicador = mult[tipoMultiplicador] || 1.0;

    // Se está editando, obter OT original (usado em preservação de valores)
    const otOriginal = otEmEdicao ? ordensTrabalho.find(o => o.id === otEmEdicao) : null;
    
    // Valores base sem multiplicador
    // Em edição: se o serviço não mudou, preservar valor/pontos originais da OT
    // para evitar alterações inesperadas quando a tabela de serviços muda.
    const codigoServicoSelecionado = servicoInfo ? servicoInfo.item : (tipoServico || '-');
    const servicoMantidoNaEdicao = !!(otOriginal && codigoServicoSelecionado === otOriginal.tipoServico);

    let valorServicoBase = 0;
    let pontosServicoBase = 0;

    if (servicoMantidoNaEdicao) {
        valorServicoBase = parseFloat(otOriginal?.valorServicoBase);
        if (isNaN(valorServicoBase)) valorServicoBase = parseFloat(otOriginal?.valorServico) || 0;
        pontosServicoBase = parseFloat(otOriginal?.pontosServico) || 0;
    } else {
        valorServicoBase = servicoInfo ? (parseFloat(servicoInfo.valor) || 0) : 0;
        pontosServicoBase = servicoInfo ? (parseFloat(servicoInfo.pontos) || 0) : 0;
    }
    
    // Checkboxes de prémios de saída
    const checkboxSabado = document.getElementById('otSabado');
    const checkboxDomingo = document.getElementById('otDomingo');
    const checkboxFestivo = document.getElementById('otFestivo');
    const checkboxPremioFestivo = document.getElementById('otPremioFestivo');
    const checkboxForaHora = document.getElementById('otForaHora');
    const checkboxPagamentoIncerto = document.getElementById('otPagamentoIncerto');
    
    const dataFormEl = document.getElementById('dataOT');
    const dataOTISO = (dataFormEl && dataFormEl.value) ? dataFormEl.value : getDataISO();
    const hojeISO = dataOTISO;
    
    const permitirAplicarHoje = otEmEdicao ? true : !premioJaAplicadoNoDia(hojeISO);
    
    // Verificar dia da semana
    const dataOTDate = new Date(dataOTISO + 'T12:00:00');
    const diaSemana = dataOTDate.getDay(); // 0=domingo, 6=sábado
    
    // Calcular prémios baseado nos checkboxes (só aplica se permitido)
    const marcadoSabado = !!(checkboxSabado && checkboxSabado.checked);
    const marcadoDomingo = !!(checkboxDomingo && checkboxDomingo.checked);
    const marcadoFestivo = !!(checkboxFestivo && checkboxFestivo.checked);
    const marcadoPremioFestivo = !!(checkboxPremioFestivo && checkboxPremioFestivo.checked);
    const marcadoForaHora = !!(checkboxForaHora && checkboxForaHora.checked);
    const marcadoPagamentoIncerto = !!(checkboxPagamentoIncerto && checkboxPagamentoIncerto.checked);
    const campoHoraForaHora = document.getElementById('horaForaHora');
    const horaForaHora = marcadoForaHora
        ? (String(campoHoraForaHora?.value || '').trim() || obterHoraAtualHHMM())
        : '';

    // Calcular multiplicadores e valor base multiplicado (inclui adicionais)
    const multObj = obterMultiplicadores();
    const tipoMultSelecionado = tipoMultiplicador || 'normal';
    let valorBaseMultiplicado = (valorServicoBase + valorAdicionalBase) * (multObj[tipoMultSelecionado] || 1.0);
    // Aplicar multiplicador automático de domingo se aplicável
    if (diaSemana === 0) {
        const multDomingo = parseFloat(multObj.bonusDomingo) || 1.0;
        if (multDomingo > 0 && multDomingo !== 1.0) {
            valorBaseMultiplicado = valorBaseMultiplicado * multDomingo;
        }
    }
    // Aplicar multiplicador feriado se checkbox estiver marcado
    if (marcadoFestivo) {
        const multFeriado = parseFloat(multObj.bonusFeriado) || 1.0;
        if (multFeriado > 0 && multFeriado !== 1.0) {
            valorBaseMultiplicado = valorBaseMultiplicado * multFeriado;
        }
    }

    // Valor total final inicial (será ajustado com prémios/bónus abaixo)
    let valorTotalFinal = valorBaseMultiplicado;
    
    let premioSabadoAplicado = 0;
    let premioDomingoAplicado = 0;
    let premioFestivoAplicado = 0;
    let bonusForaHoraAplicado = 0;
    
    if (permitirAplicarHoje) {
        if (marcadoSabado) {
            premioSabadoAplicado = parseFloat(multObj?.premioSabado) || 0;
        }
        if (marcadoDomingo) {
            premioDomingoAplicado = parseFloat(multObj?.premioDomingo) || 0;
        }
        if (marcadoPremioFestivo) {
            premioFestivoAplicado = parseFloat(multObj?.premioFestivo) || 0;
        }
    }

    // Bônus por OT Fora de Hora — aplica por OT (sem restrição de 1x por dia)
    if (marcadoForaHora) {
        const bfhValor = parseFloat(multObj?.bonusOTForaHora) || 0;
        const bfhTipo = multObj?.bonusOTForaHoraTipo || 'valor';
        if (bfhValor > 0) {
            if (bfhTipo === 'valor') {
                bonusForaHoraAplicado = bfhValor;
            } else if (bfhTipo === 'percentagem') {
                // percentagem calculada sobre o valor base multiplicado (sem incluir já o bónus)
                bonusForaHoraAplicado = valorBaseMultiplicado * bfhValor / 100;
            } else if (bfhTipo === 'multiplicador') {
                bonusForaHoraAplicado = valorBaseMultiplicado * bfhValor;
            }
        }
    }
    
    // Total de prémios aplicados
    const premioTotalAplicado = premioSabadoAplicado + premioDomingoAplicado + premioFestivoAplicado;

    // Valor final do serviço que será salvo na OT
    const valorServicoFinal = valorBaseMultiplicado + premioTotalAplicado + (typeof bonusForaHoraAplicado === 'number' ? bonusForaHoraAplicado : 0);
    
    // Se está em modo edição, atualizar ao invés de criar nova
    if (otEmEdicao) {
        const index = ordensTrabalho.findIndex(o => o.id === otEmEdicao);
        if (index !== -1) {
            // Capturar dados antigos para verificar se precisa limpar prémios
            const otAntiga = ordensTrabalho[index];
            const dataAntigaISO = otAntiga ? getDataISO(otAntiga.data) : null;

            // Devolver ao estoque os materiais antigos e dar baixa nos novos
            devolverEstoqueMateriais(otAntiga?.materiaisUsados || []);
            baixarEstoqueMateriais(materiaisTemp);

            // Manter o ID original
            const otAtualizada = {
                ...ordensTrabalho[index],
                data: dataOTISO + 'T00:00:00',
                numeroOT: numeroOT || '-',
                tipoServico: servicoInfo ? servicoInfo.item : (otOriginal?.tipoServico || tipoServico || '-'),
                categoria: categoriaSelecionada,
                rede: servicoInfo ? servicoInfo.red : (otOriginal?.rede || ''),
                tipologia: servicoInfo ? servicoInfo.tipologia : (otOriginal?.tipologia || ''),
                adicional: adicionaisTexto,
                adicionais: [...adicionaisTemp], // Array completo de adicionais
                valorAdicional: valorAdicionalBase,
                valorServicoBase: valorServicoBase, // Valor base do serviço (sem adicionais/multiplicador)
                pontosServico: pontosServicoBase,
                pontosAdicional: pontosAdicionalBase,
                multiplicador: tipoMultiplicador,
                valorMultiplicador: valorMultiplicador,
                otSabado: marcadoSabado,
                otDomingo: marcadoDomingo,
                otFestivo: marcadoFestivo,
                otPremioFestivo: marcadoPremioFestivo,
                otForaHora: marcadoForaHora,
                pagamentoIncerto: marcadoPagamentoIncerto,
                horaForaHora: horaForaHora,
                premioSabadoAplicado: marcadoSabado ? premioSabadoAplicado : 0,
                premioDomingoAplicado: marcadoDomingo ? premioDomingoAplicado : 0,
                premioFestivoAplicado: marcadoPremioFestivo ? premioFestivoAplicado : 0,
                bonusForaHoraAplicado: marcadoForaHora ? bonusForaHoraAplicado : 0,
                diaSemana: diaSemana,
                equipamentos: [...equipamentosTemp],
                materiaisUsados: [...materiaisTemp],
                tipoTrabalho: document.getElementById('tipoTrabalho').value || '-',
                observacoes: document.getElementById('observacoes').value || '',
                // Garantir que o valor salvo no registro inclui o bónus por OT e prémios de saída aplicados
                valorServico: (valorBaseMultiplicado + premioTotalAplicado + (typeof bonusForaHoraAplicado === 'number' ? bonusForaHoraAplicado : 0))
            };
            ordensTrabalho[index] = otAtualizada;
            
            salvarDados();

            // Garantir atualização imediata de todas as views que mostram OTs
            try { atualizarTabela(); } catch (e) {}
            try { atualizarResumos(); } catch (e) {}
            try { if (typeof atualizarTabelaLogistica === 'function') atualizarTabelaLogistica(); } catch (e) {}
            try { if (typeof atualizarListaAdicionais === 'function') atualizarListaAdicionais(); } catch (e) {}

            // Sincronizar histórico para refletir mudanças em relatórios/consultas
            removerOTDoHistorico(otAtualizada.id);
            garantirOTNoHistorico(otAtualizada);
            salvarHistoricoOT();
            
            // Se removeu prémios, limpar do registro do dia (para PDF)
            if (dataAntigaISO) {
                limparPremiosDoDiaSeNaoExistirMaisOT(dataAntigaISO);
            }
            // Também verificar a nova data se mudou
            if (dataOTISO !== dataAntigaISO) {
                limparPremiosDoDiaSeNaoExistirMaisOT(dataOTISO);
            }

            // Regravar prémio do dia conforme o estado atual da OT editada
            if (premioTotalAplicado > 0) {
                setPremioNoDiaSeMaior(dataOTISO, premioTotalAplicado, otAtualizada.data);
            }
            
            atualizarTabela();
            atualizarResumos();
            atualizarUIFestivoPorDia();
            
            // Limpar modo edição
            cancelarEdicao();
            
            alert('Ordem de trabalho atualizada com sucesso!');
            return;
        }
    }
    
    const ot = {
        id: Date.now(),
        // Guardar a data da OT (não a data/hora de cadastro), para o PDF sempre mostrar correto
        data: dataOTISO + 'T00:00:00',
        numeroOT: numeroOT || '-',
        tipoServico: servicoInfo ? servicoInfo.item : (tipoServico || '-'),
        categoria: categoriaSelecionada,
        rede: servicoInfo ? servicoInfo.red : '',
        tipologia: servicoInfo ? servicoInfo.tipologia : '',
        adicional: adicionaisTexto,
        adicionais: [...adicionaisTemp], // Array completo de adicionais
        valorAdicional: valorAdicionalBase,
        valorServicoBase: valorServicoBase, // Valor base do serviço (sem adicionais/multiplicador)
        pontosServico: pontosServicoBase,
        pontosAdicional: pontosAdicionalBase,
        multiplicador: tipoMultiplicador,
        valorMultiplicador: valorMultiplicador,
        // Flags de prémios
        otSabado: (marcadoSabado && permitirAplicarHoje),
        otDomingo: (marcadoDomingo && permitirAplicarHoje),
        otFestivo: (marcadoFestivo && permitirAplicarHoje),
        otPremioFestivo: (marcadoPremioFestivo && permitirAplicarHoje),
        otForaHora: marcadoForaHora,
        pagamentoIncerto: marcadoPagamentoIncerto,
    horaForaHora: horaForaHora,
        // Valores dos prémios aplicados
        premioSabadoAplicado: premioSabadoAplicado,
        premioDomingoAplicado: premioDomingoAplicado,
        premioFestivoAplicado: premioFestivoAplicado,
        bonusForaHoraAplicado: bonusForaHoraAplicado,
        diaSemana: diaSemana, // Guardar dia da semana para referência
        equipamentos: [...equipamentosTemp], // Copiar array de equipamentos
        materiaisUsados: [...materiaisTemp], // Copiar array de materiais usados (baixa no almoxarifado)
        tipoTrabalho: document.getElementById('tipoTrabalho').value || '-',
        observacoes: document.getElementById('observacoes').value || '',
        valorServico: valorServicoFinal
    };
    
    ordensTrabalho.push(ot);

    // Dar baixa no estoque dos materiais usados nesta OT
    baixarEstoqueMateriais(materiaisTemp);

    // Arquivar no histórico do mês (não apagar meses antigos)
    garantirOTNoHistorico(ot);
    salvarHistoricoOT();

    // Se aplicou algum prémio hoje, registrar que o prémio do dia já foi usado
    if (premioTotalAplicado > 0) {
        setPremioNoDiaSeMaior(hojeISO, premioTotalAplicado, ot.data);
    }

    salvarDados();
    atualizarTabela();
    atualizarResumos();
    limparFormulario();

    // Atualizar UI (desabilita se já aplicou)
    atualizarUIFestivoPorDia();
    
    alert('Ordem de trabalho registrada com sucesso!');
});

function limparFormulario() {
    document.getElementById('formOT').reset();
    // Repor data com hoje (o reset() limpa o campo de data)
    const campoData = document.getElementById('dataOT');
    if (campoData) campoData.value = getHojeISO();
    limparCamposServico();
    
    // Resetar multiplicador para normal
    const multiplicadorEl = document.getElementById('multiplicadorServico');
    if (multiplicadorEl) {
        multiplicadorEl.value = 'normal';
    }

    // Resetar checkboxes de prémios
    const checkboxSabado = document.getElementById('otSabado');
    const checkboxDomingo = document.getElementById('otDomingo');
    const checkboxFestivo = document.getElementById('otFestivo');
    const checkboxPremioFestivo = document.getElementById('otPremioFestivo');
    const checkboxForaHora = document.getElementById('otForaHora');
    const checkboxPagamentoIncerto = document.getElementById('otPagamentoIncerto');
    const inputHoraForaHora = document.getElementById('horaForaHora');
    if (checkboxSabado) checkboxSabado.checked = false;
    if (checkboxDomingo) checkboxDomingo.checked = false;
    if (checkboxFestivo) checkboxFestivo.checked = false;
    if (checkboxPremioFestivo) checkboxPremioFestivo.checked = false;
    if (checkboxForaHora) checkboxForaHora.checked = false;
    if (checkboxPagamentoIncerto) checkboxPagamentoIncerto.checked = false;
    if (inputHoraForaHora) inputHoraForaHora.value = '';
    
    // Esconder badges
    const badgeSabado = document.getElementById('badgeSabado');
    const badgeDomingo = document.getElementById('badgeDomingo');
    const badgeFestivo = document.getElementById('badgeFestivo');
    const badgeBonus = document.getElementById('badgeBonus');
    const badgeForaHora = document.getElementById('badgeForaHora');
    const badgeIncerta = document.getElementById('badgeIncerta');
    if (badgeIncerta) badgeIncerta.style.display = 'none';
    if (badgeSabado) badgeSabado.style.display = 'none';
    if (badgeDomingo) badgeDomingo.style.display = 'none';
    if (badgeFestivo) badgeFestivo.style.display = 'none';
    if (badgeBonus) badgeBonus.style.display = 'none';
    if (badgeForaHora) badgeForaHora.style.display = 'none';

    // Atualizar preview do prémio
    calcularValorTotal();

    // Atualizar estado dos checkboxes (pode ficar desabilitado se já aplicado hoje)
    atualizarUIFestivoPorDia();
    
    equipamentosTemp = [];
    atualizarListaEquipamentos();
    
    adicionaisTemp = [];
    atualizarListaAdicionais();

    materiaisTemp = [];
    atualizarListaMateriaisOT();

    // Fechar sugestões abertas de equipamento/material, se houver
    const boxMaterial = document.getElementById('sugestoesMaterial');
    const boxEquipamento = document.getElementById('sugestoesEquipamento');
    if (boxMaterial) { boxMaterial.style.display = 'none'; boxMaterial.innerHTML = ''; }
    if (boxEquipamento) { boxEquipamento.style.display = 'none'; boxEquipamento.innerHTML = ''; }
}

function obterValorServico(itemMOI) {
    const servico = getServicoInfo(itemMOI);
    return servico ? servico.valor : 0;
}

function popularTodosServicos() {
    // Usa o novo sistema de servicos-custom.js
    if (typeof popularSelectsServicos === 'function') {
        popularSelectsServicos();
        atualizarOpcoesFiltroCategoria();
    } else {
        console.error('Sistema de serviços customizados não carregado!');
    }
}

function atualizarOpcoesFiltroCategoria() {
    const filtroEl = document.getElementById('filtroCategoria');
    if (!filtroEl) return;

    const valorAtual = filtroEl.value;
    const categoriasOT = (ordensTrabalho || []).map(o => o.categoria).filter(Boolean);

    let categoriasServicos = [];
    if (typeof carregarServicosCustomizados === 'function') {
        categoriasServicos = carregarServicosCustomizados().map(s => s.categoria).filter(Boolean);
    }

    const categorias = [...new Set([...categoriasServicos, ...categoriasOT])]
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b, 'pt-BR'));

    filtroEl.innerHTML = '<option value="">Todas Categorias</option>';
    categorias.forEach(cat => {
        const opt = document.createElement('option');
        opt.value = cat;
        opt.textContent = cat;
        filtroEl.appendChild(opt);
    });

    if (valorAtual && categorias.includes(valorAtual)) {
        filtroEl.value = valorAtual;
    }
}

// Carrega os tipos de trabalho do localStorage (padrão + personalizados) no select #tipoTrabalho
function carregarTiposTrabalho() {
    const select = document.getElementById('tipoTrabalho');
    if (!select) return;

    const PADRAO = [
        { id: 'instalacao', nome: 'Instalação' },
        { id: 'avaria',     nome: 'Avaria' },
        { id: 'migracao',   nome: 'Migração' }
    ];

    let tipos = PADRAO;
    try {
        const saved = localStorage.getItem('tiposTrabalhoCustom');
        if (saved) {
            const arr = JSON.parse(saved);
            if (arr && arr.length > 0) tipos = arr;
        }
    } catch { tipos = PADRAO; }

    const valorAtual = select.value;
    select.innerHTML = '<option value="">Selecione...</option>';
    tipos.forEach(t => {
        const opt = document.createElement('option');
        opt.value = t.id;
        opt.textContent = t.nome;
        select.appendChild(opt);
    });
    // Restaurar valor se ainda existir
    if (valorAtual) select.value = valorAtual;
}

function popularAdicionais() {
    // Já é populado pelo servicos-custom.js automaticamente
    // Esta função mantida apenas para compatibilidade
}

function atualizarValorAdicional() {
    const select = document.getElementById('adicionalServico');
    
    if (select.value) {
        try {
            const adicional = JSON.parse(select.value);
            const valorAdicional = adicional.valor || 0;
            document.getElementById('valorAdicional').value = valorAdicional.toFixed(2);
        } catch (e) {
            console.error('Erro ao processar adicional:', e);
            document.getElementById('valorAdicional').value = '0.00';
        }
    } else {
        document.getElementById('valorAdicional').value = '0.00';
    }
    
    calcularValorTotal();
}

function calcularValorTotal() {
    // Usa função do servicos-custom.js que suporta multiplicadores
    if (typeof calcularValorTotalComMultiplicador === 'function') {
        calcularValorTotalComMultiplicador();

        // Festivo: NÃO somar no "valorTotal" (o prémio deve aparecer separado no PDF)
        const checkboxFestivo = document.getElementById('otFestivo');
        const badgeFestivo = document.getElementById('badgeFestivo');
        if (badgeFestivo) {
            badgeFestivo.style.display = (checkboxFestivo && checkboxFestivo.checked) ? 'inline-flex' : 'none';
        }

        // Atualiza preview/estado (inclui regra 1x por dia)
        atualizarUIFestivoPorDia();
    } else {
        // Fallback para cálculo simples
        const valorServico = parseFloat(document.getElementById('valorServico').value.replace(' ', '').replace(',', '.')) || 0;
        const valorAdicional = parseFloat(document.getElementById('valorAdicional').value.replace(' ', '').replace(',', '.')) || 0;
        let total = valorServico + valorAdicional;

        const checkboxFestivo = document.getElementById('otFestivo');
        const badgeFestivo = document.getElementById('badgeFestivo');
        if (badgeFestivo) {
            badgeFestivo.style.display = (checkboxFestivo && checkboxFestivo.checked) ? 'inline-flex' : 'none';
        }
        const checkboxForaHora = document.getElementById('otForaHora');
        const badgeForaHora = document.getElementById('badgeForaHora');
        if (badgeForaHora) {
            badgeForaHora.style.display = (checkboxForaHora && checkboxForaHora.checked) ? 'inline-flex' : 'none';
        }

        // Festivo: NÃO somar no total do serviço
        atualizarUIFestivoPorDia();

        document.getElementById('valorTotal').value = ` ${total.toFixed(2)}`;

        const descontoPct = (typeof obterDescontoPercentual === 'function') ? (parseFloat(obterDescontoPercentual()) || 0) : 0;
        const valorLiquido = Math.max(0, total * (1 - (descontoPct / 100)));
        const valorLiquidoEl = document.getElementById('valorLiquidoTecnico');
        if (valorLiquidoEl) valorLiquidoEl.value = valorLiquido.toFixed(2);
    }
}

function popularServicosPorCategoria(categoria) {
    const select = document.getElementById('tipoServico');
    
    if (!categoria) {
        select.disabled = true;
        select.innerHTML = '<option value="">Selecione a categoria primeiro...</option>';
        limparCamposServico();
        return;
    }
    
    // Verificar se servicosMOI existe
    if (typeof servicosMOI === 'undefined') {
        console.error('servicosMOI não está definido!');
        select.innerHTML = '<option value="">Erro ao carregar serviços</option>';
        return;
    }
    
    // Habilitar select e limpar
    select.disabled = false;
    select.innerHTML = '<option value="">Selecione um serviço...</option>';
    
    // Filtrar serviços pela categoria selecionada
    const servicosFiltrados = servicosMOI.filter(s => s.categoria === categoria);
    
    if (servicosFiltrados.length === 0) {
        select.innerHTML = '<option value="">Nenhum serviço encontrado nesta categoria</option>';
        return;
    }
    
    servicosFiltrados.forEach(servico => {
        const option = document.createElement('option');
        option.value = JSON.stringify(servico);
        option.textContent = `${servico.tipologia}`;
        option.dataset.valor = servico.valor;
        option.dataset.red = servico.red;
        option.dataset.categoria = servico.categoria;
        option.dataset.tipologia = servico.tipologia;
        select.appendChild(option);
    });
    
    limparCamposServico();
}

function limparCamposServico() {
    document.getElementById('valorServico').value = '';
    document.getElementById('categoriaServico').value = '';
    document.getElementById('valorTotal').value = '';
    const valorLiquidoEl = document.getElementById('valorLiquidoTecnico');
    if (valorLiquidoEl) valorLiquidoEl.value = '';
}

function atualizarValorServico() {
    const select = document.getElementById('tipoServico');
    
    if (select.value) {
        try {
            const servico = JSON.parse(select.value);
            const valor = parseFloat(servico.valor) || 0;
            const categoria = servico.categoria || '';
            const codigo = servico.item || '';
            const descricao = servico.tipologia || '';
            
            // Atualizar campos readonly
            document.getElementById('valorServico').value = valor.toFixed(2);
            document.getElementById('categoriaServico').value = categoria;
            
            // Auto-selecionar tipo de trabalho baseado no código/descrição
            const selectTipoTrabalho = document.getElementById('tipoTrabalho');
            if (selectTipoTrabalho) {
                const tipoAssociado = String(servico.tipoTrabalho || '').trim();

                // 1) Prioridade: tipo associado no serviço (Opções)
                if (tipoAssociado) {
                    const norm = (s) => String(s || '')
                        .normalize('NFD')
                        .replace(/[\u0300-\u036f]/g, '')
                        .toLowerCase()
                        .trim();

                    const opts = Array.from(selectTipoTrabalho.options || []);
                    const nAssoc = norm(tipoAssociado);

                    let opt = opts.find(o => o.value === tipoAssociado);
                    if (!opt) {
                        opt = opts.find(o => norm(o.value) === nAssoc || norm(o.textContent).includes(nAssoc));
                    }

                    if (opt) {
                        selectTipoTrabalho.value = opt.value;
                    }
                } else {
                    // 2) Fallback: inferência por código/descrição (retrocompatibilidade)
                    if (codigo.startsWith('INST') || categoria.includes('INSTALACIONES')) {
                        // Verificar se é migração (reutilizada)
                        if (descricao.toLowerCase().includes('reutilizada') || 
                            descricao.toLowerCase().includes('reutilizado') ||
                            descricao.toLowerCase().includes('migracion') ||
                            descricao.toLowerCase().includes('migração')) {
                            selectTipoTrabalho.value = 'migracao';
                        } else {
                            selectTipoTrabalho.value = 'instalacao';
                        }
                    } else if (codigo.startsWith('AVAR') || categoria.includes('AVERIAS') || categoria.includes('POSTVENTAS')) {
                        selectTipoTrabalho.value = 'avaria';
                    }
                }
            }
            
            // Calcular total com multiplicador
            calcularValorTotal();
        } catch (e) {
            console.error('Erro ao processar serviço:', e);
            limparCamposServico();
        }
    } else {
        limparCamposServico();
    }
}

function salvarDados() {
    localStorage.setItem('ordensTrabalho', JSON.stringify(ordensTrabalho));
    notificarMudancaParaSync('ordensTrabalho');
}

// Data principal da OT (campo `data`, o mesmo mostrado na tabela).
// Aceita os formatos usados pelo app: YYYY-MM-DD, ISO com hora e DD/MM/YYYY.
function timestampDataOT(ot) {
    const bruto = String((ot && ot.data) || '').trim();
    if (!bruto) return null;
    let ano, mes, dia;
    let m = bruto.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) {
        ano = Number(m[1]); mes = Number(m[2]); dia = Number(m[3]);
    } else if ((m = bruto.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})/))) {
        dia = Number(m[1]); mes = Number(m[2]); ano = Number(m[3]);
    } else {
        const t = Date.parse(bruto);
        return Number.isNaN(t) ? null : t;
    }
    const t = Date.UTC(ano, mes - 1, dia);
    const d = new Date(t);
    // Rejeita datas impossíveis (ex.: 31/02) em vez de deixar rolar de mês.
    if (d.getUTCFullYear() !== ano || d.getUTCMonth() !== mes - 1 || d.getUTCDate() !== dia) return null;
    return t;
}

// Ordena a base da data mais antiga para a mais recente. A tabela mostra
// a mais recente primeiro (ordemExibicaoOTs), então a tela fica
// recente -> antiga. Empates mantêm a ordem relativa e ordens sem
// data válida vão para o fim, sem sumir.
function ordenarOrdensPorData(lista) {
    return (Array.isArray(lista) ? lista : [])
        .map((ot, indice) => ({ ot, indice, t: timestampDataOT(ot) }))
        .sort((a, b) => {
            if (a.t === null && b.t === null) return a.indice - b.indice;
            if (a.t === null) return 1;
            if (b.t === null) return -1;
            return (a.t - b.t) || (a.indice - b.indice);
        })
        .map(item => item.ot);
}

// Ordem de exibição da tabela: mais recente primeiro. Se a base já está
// organizada por data, empates mantêm a ordem relativa e sem-data vai
// para o fim da tela; senão, mantém o comportamento atual (inverter a
// lista), só empurrando sem-data para o fim.
function ordemExibicaoOTs(lista) {
    const itens = (Array.isArray(lista) ? lista : [])
        .map((ot, indice) => ({ ot, indice, t: timestampDataOT(ot) }));
    const validos = itens.filter(item => item.t !== null);
    const baseOrganizada = validos.every((item, i) => i === 0 || validos[i - 1].t <= item.t);
    if (baseOrganizada) {
        return itens.sort((a, b) => {
            if (a.t === null && b.t === null) return a.indice - b.indice;
            if (a.t === null) return 1;
            if (b.t === null) return -1;
            return (b.t - a.t) || (a.indice - b.indice);
        }).map(item => item.ot);
    }
    const invertida = [...itens].reverse();
    return [...invertida.filter(item => item.t !== null),
            ...invertida.filter(item => item.t === null)].map(item => item.ot);
}

function organizarOrdensPorData() {
    const ordenadas = ordenarOrdensPorData(ordensTrabalho);
    const mudou = ordenadas.some((ot, i) => ot !== ordensTrabalho[i]);
    if (mudou) {
        ordensTrabalho = ordenadas;
        // Edição real: persiste e sincroniza pelo mecanismo existente.
        salvarDados();
    }
    // Rerenderiza mantendo a busca/filtros que já estavam na tela.
    const termo = (document.getElementById('pesquisaMAC')?.value || '').trim();
    if (termo) pesquisarPorMAC();
    else aplicarFiltros();
}

function atualizarTabela(filtrarMes = null) {
    const tbody = document.getElementById('corpoTabela');
    tbody.innerHTML = '';
    atualizarOpcoesFiltroCategoria();
    
    let otsFiltradas = ordensTrabalho;
    
    // Se não foi especificado filtro, usar o mês atual por padrão
    const mesParaFiltrar = filtrarMes || getMesAtualISO();
    
    // Aplicar filtro de mês (sempre filtra)
    otsFiltradas = otsFiltradas.filter(ot => {
        const dataOT = new Date(ot.data);
        const mesAno = `${dataOT.getFullYear()}-${String(dataOT.getMonth() + 1).padStart(2, '0')}`;
        return mesAno === mesParaFiltrar;
    });
    
    // Atualizar o select do filtro para mostrar o mês atual
    const filtroMesEl = document.getElementById('filtroMes');
    if (filtroMesEl && !filtrarMes) {
        filtroMesEl.value = mesParaFiltrar;
    }
    
    if (otsFiltradas.length === 0) {
        tbody.innerHTML = '<tr class="empty-state"><td colspan="7">Nenhuma ordem de trabalho encontrada neste mês</td></tr>';
        return;
    }
    
    ordemExibicaoOTs(otsFiltradas).forEach(ot => {
        const tr = document.createElement('tr');
        const data = new Date(ot.data);
        
        // Formatar equipamentos para exibição
        const equipamentosTexto = ot.equipamentos && ot.equipamentos.length > 0
            ? ot.equipamentos.map(eq => typeof eq === 'string' ? eq : `${eq.tipo}: ${eq.mac}`).join(', ')
            : (ot.macEquipamento || '-');
        
        // Identificar se é dia especial para destacar na tabela
        const diaSemana = data.getDay();
        const isFestivo = ot.otFestivo === true;
        const isBonus = ot.otPremioFestivo === true || (parseFloat(ot.premioFestivoAplicado) || 0) > 0;
        const isForaHora = ot.otForaHora === true;
        let badgeDia = '';
        if (isFestivo) {
            badgeDia = '<span style="background:#9c27b0;color:#fff;padding:2px 6px;border-radius:4px;font-size:10px;margin-left:5px;">🎉 FESTIVO</span>';
        }
        if (isBonus) {
            badgeDia += '<span style="background:#8e44ad;color:#fff;padding:2px 6px;border-radius:4px;font-size:10px;margin-left:5px;">🎁 BÔNUS</span>';
        }
        if (diaSemana === 0) {
            badgeDia += '<span style="background:#e91e63;color:#fff;padding:2px 6px;border-radius:4px;font-size:10px;margin-left:5px;">DOM</span>';
        } else if (diaSemana === 6) {
            badgeDia += '<span style="background:#ff9800;color:#fff;padding:2px 6px;border-radius:4px;font-size:10px;margin-left:5px;">SÁB</span>';
        }
        if (isForaHora) {
            badgeDia += '<span style="background:#2196f3;color:#fff;padding:2px 6px;border-radius:4px;font-size:10px;margin-left:5px;">⏱️ FORA HORA</span>';
        }
        if (ot.pagamentoIncerto === true) {
            badgeDia += '<span style="background:#d32f2f;color:#fff;padding:2px 6px;border-radius:4px;font-size:10px;margin-left:5px;">⚠️ INCERTA</span>';
        }

        // Mostrar tipo de trabalho com serviço e categoria como subtexto
        const tipoLabel = formatarTipoTrabalho(ot.tipoTrabalho);
        const tipoCell = tipoLabel || '-';

        // Coluna "Tipo de Serviço": tipologia/descrição do serviço
        const tipologiaTexto = ot.tipologia || '-';
        const servicoCell = `<small>${tipologiaTexto}</small>`;
        
        tr.innerHTML = `
            <td>${data.toLocaleDateString('pt-BR')}${badgeDia}</td>
            <td><strong>${ot.numeroOT}</strong></td>
            <td>${tipoCell}</td>
            <td><small>${ot.adicional ? ot.adicional : '-'}</small></td>
            <td>${servicoCell}</td>
            <td><strong style="color: #27ae60;">€ ${ot.valorServico.toFixed(2)}</strong></td>
            <td>
                <button class="btn-edit" onclick="editarOT(${ot.id})" title="Editar">✏️</button>
                <button class="btn-delete" onclick="deletarOT(${ot.id})" title="Excluir">🗑️</button>
            </td>
        `;
        
        tbody.appendChild(tr);
    });
}

function formatarTipoTrabalho(tipo) {
    const fixos = {
        'instalacao': '🔧 Instalação',
        'avaria': '⚙️ Avaria',
        'manutencao': '⚙️ Avaria', // compatibilidade com registros antigos
        'migracao': '🔄 Migração'
    };
    if (fixos[tipo]) return fixos[tipo];
    // Verificar nos tipos personalizados guardados
    try {
        const saved = localStorage.getItem('tiposTrabalhoCustom');
        if (saved) {
            const arr = JSON.parse(saved);
            const encontrado = arr && arr.find(t => t.id === tipo || t.nome === tipo);
            if (encontrado) return '🏷️ ' + encontrado.nome;
        }
    } catch {}
    return tipo || '-';
}

function removerOTDoHistorico(id) {
    try {
        if (!historicoOTPorMes || !id) return;
        let alterou = false;
        Object.keys(historicoOTPorMes).forEach(mesAno => {
            const lista = Array.isArray(historicoOTPorMes[mesAno]) ? historicoOTPorMes[mesAno] : [];
            const nova = lista.filter(ot => ot && String(ot.id) !== String(id));
            if (nova.length !== lista.length) {
                historicoOTPorMes[mesAno] = nova;
                alterou = true;
            }
        });
        if (alterou) salvarHistoricoOT();
    } catch (e) {
        console.warn('Falha ao remover OT do histórico:', e);
    }
}

function limparPremiosDoDiaSeNaoExistirMaisOT(dataISO) {
    try {
        if (!dataISO) return;

        // Verificar se ainda existe alguma OT neste dia com prémios (Sábado, Domingo ou Festivo)
        const aindaExistePremioNoDia = ordensTrabalho.some(ot => {
            if (!ot) return false;
            const dataOT = getDataISO(ot.data);
            if (dataOT !== dataISO) return false;
            
            // Verificar se tem algum prémio em € aplicado neste dia
            const temSabado = (parseFloat(ot.premioSabadoAplicado) || 0) > 0 || ot.otSabado;
            const temDomingo = (parseFloat(ot.premioDomingoAplicado) || 0) > 0 || ot.otDomingo;
            const temFestivo = (parseFloat(ot.premioFestivoAplicado) || 0) > 0 || ot.otPremioFestivo;
            return temSabado || temDomingo || temFestivo;
        });

        // Se não existe mais nenhuma OT com prémio neste dia, limpar o registro
        if (!aindaExistePremioNoDia && premiosFestivosPorDia && premiosFestivosPorDia[dataISO]) {
            delete premiosFestivosPorDia[dataISO];
            salvarPremiosFestivosPorDia();
        }
    } catch (e) {
        console.warn('Falha ao limpar prémios do dia:', e);
    }
}

// Manter compatibilidade com nome antigo
function limparPremioFestivoDoDiaSeNaoExistirMaisOTFestiva(dataISO) {
    limparPremiosDoDiaSeNaoExistirMaisOT(dataISO);
}


// ── Tombstones de ordens apagadas (ordensApagadas, sincronizado) ──────
// Apagar sem tombstone fazia a ordem voltar: a mesclagem de sync une os
// registros dos dois aparelhos e a cópia antiga ressuscitava. O tombstone
// guarda a identidade da ordem (id; sem id, impressão dos campos) e o
// momento da exclusão. Ordem recriada/reimportada depois tem id novo e
// sobrevive; cópias anteriores à exclusão continuam fora.
function normOTApagada(valor) {
    return String(valor || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}
function dataISOApagada(valor) {
    const bruto = String(valor || '').trim();
    let m = bruto.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) return m[1] + '-' + m[2].padStart(2, '0') + '-' + m[3].padStart(2, '0');
    m = bruto.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (m) return m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0');
    return '';
}
function impressaoOTApagada(ot) {
    const equip = (Array.isArray(ot && ot.equipamentos) ? ot.equipamentos : []).map(function (e) {
        const bruto = e && typeof e === 'object' ? (e.serial || e.mac || e.nome || '') : e;
        return String(bruto || '').replace(/^(Router|Deco|Mesh|Chip)\s*[—-]\s*/i, '')
            .replace(/\s*\(\d+\)\s*$/, '').trim().toUpperCase();
    }).filter(Boolean).sort();
    const mat = (Array.isArray(ot && ot.materiaisUsados) ? ot.materiaisUsados : []).map(function (m) {
        const nome = String(m && typeof m === 'object' ? (m.nome || m.descricao || m.codigo || '') : m || '');
        const codigo = nome.match(/^\d{5,7}\b/);
        return codigo ? codigo[0] : nome.trim().toLowerCase();
    }).filter(Boolean).sort();
    // Mesma forma estável de js/syncMerge.js (chaves ordenadas).
    return JSON.stringify({
        data: dataISOApagada(ot && (ot.data || ot.dataOrdem)),
        equipamentos: equip,
        materiais: mat,
        numeroOT: normOTApagada(ot && (ot.numeroOT || ot.ot)),
        tipo: String((ot && (ot.tipoServico || ot.tipoTrabalho || ot.tipo)) || ''),
        valor: parseFloat(ot && ot.valorServico) || 0
    });
}
function lerOrdensApagadas() {
    try {
        const lista = JSON.parse(localStorage.getItem('ordensApagadas') || '[]');
        return Array.isArray(lista) ? lista : [];
    } catch { return []; }
}
function registarTombstoneOT(ot) {
    const id = ot && ot.id != null && ot.id !== '' ? String(ot.id) : null;
    const tombstone = {
        chave: id ? 'id:' + id : 'sem-id:' + impressaoOTApagada(ot || {}),
        id: id,
        numeroOT: normOTApagada(ot && (ot.numeroOT || ot.ot)),
        data: dataISOApagada(ot && (ot.data || ot.dataOrdem)),
        impressao: impressaoOTApagada(ot || {}),
        apagadoEm: new Date().toISOString()
    };
    const lista = lerOrdensApagadas().filter(t => t && t.chave !== tombstone.chave);
    lista.push(tombstone);
    localStorage.setItem('ordensApagadas', JSON.stringify(lista));
    return tombstone;
}
function criadoEmMsApagada(registro) {
    for (const campo of ['guardadoEm', 'criadoEm', 'createdAt']) {
        const t = Date.parse((registro && registro[campo]) || '');
        if (!Number.isNaN(t)) return t;
    }
    const id = Number(registro && registro.id);
    if (Number.isFinite(id) && id > 946684800000 && id < 4102444800000) return id;
    return null;
}
function ordemEstaApagada(registro, tombstones) {
    if (!registro || typeof registro !== 'object') return false;
    const lista = Array.isArray(tombstones) ? tombstones : lerOrdensApagadas();
    return lista.some(function (t) {
        if (!t) return false;
        if (t.id != null && registro.id != null && String(registro.id) === String(t.id)) return true;
        const apagadoMs = Date.parse(t.apagadoEm || '');
        const criadoMs = criadoEmMsApagada(registro);
        if (!(Number.isNaN(apagadoMs) || criadoMs === null || criadoMs <= apagadoMs)) return false;
        const numero = normOTApagada(registro.numeroOT || registro.ot);
        if (t.numeroOT && numero && numero === t.numeroOT) {
            const dataReg = dataISOApagada(registro.data || registro.dataOrdem);
            if (!t.data || !dataReg || dataReg === t.data) return true;
        }
        return t.id == null && registro.id == null && !!t.impressao &&
            impressaoOTApagada(registro) === t.impressao;
    });
}

function deletarOT(id) {
    if (confirm('Deseja realmente excluir esta ordem de trabalho?')) {
        // Capturar dados antes de remover, para limpar histórico e festivo do dia corretamente.
        // Comparar ids como texto: id guardado como string também apaga.
        const otRemovida = ordensTrabalho.find(ot => ot && String(ot.id) === String(id));
        if (!otRemovida) return;
        const dataISO = getDataISO(otRemovida.data);

        // Tombstone primeiro: é ele que impede a ordem de voltar do outro
        // aparelho, da nuvem, do histórico ou de um backup antigo.
        const tombstone = registarTombstoneOT(otRemovida);

        // Devolver ao estoque os materiais usados nesta OT
        devolverEstoqueMateriais(otRemovida.materiaisUsados || []);

        ordensTrabalho = ordensTrabalho.filter(ot => ot && !ordemEstaApagada(ot, [tombstone]));
        removerOTDoHistorico(otRemovida.id);
        // Histórico também sai por tombstone (cópias com outro id/sem id).
        let historicoMudou = false;
        Object.keys(historicoOTPorMes || {}).forEach(mesAno => {
            const lista = Array.isArray(historicoOTPorMes[mesAno]) ? historicoOTPorMes[mesAno] : [];
            const nova = lista.filter(ot => ot && !ordemEstaApagada(ot, [tombstone]));
            if (nova.length !== lista.length) { historicoOTPorMes[mesAno] = nova; historicoMudou = true; }
        });
        if (historicoMudou) salvarHistoricoOT();
        // Print do Relatório da mesma OT também sai, senão ela continua no
        // PDF/Excel guardado. Reimportar o print depois revive (carimbo novo).
        try {
            const numero = normOTApagada(otRemovida.numeroOT || otRemovida.ot);
            if (numero) {
                const prints = JSON.parse(localStorage.getItem('controlePrints') || '[]');
                const restantes = (Array.isArray(prints) ? prints : [])
                    .filter(r => r && !ordemEstaApagada(r, [tombstone]));
                localStorage.setItem('controlePrints', JSON.stringify(restantes));
                localStorage.setItem('controlePrintsBackup', JSON.stringify(restantes));
                const apagados = JSON.parse(localStorage.getItem('controlePrintsApagados') || '[]');
                if (!apagados.some(o => normOTApagada(o) === numero)) apagados.push(numero);
                localStorage.setItem('controlePrintsApagados', JSON.stringify(apagados));
            }
        } catch (e) { console.warn('Falha ao limpar print da OT apagada:', e); }
        // Se essa OT era a última festiva do dia, limpar o map diário para não “travar” o checkbox
        limparPremioFestivoDoDiaSeNaoExistirMaisOTFestiva(dataISO);

        salvarDados();
        atualizarTabela();
        atualizarResumos();
        atualizarUIFestivoPorDia();

        notificarMudancaParaSync('deletarOT');
    }
}

// Variável para guardar ID da OT sendo editada
let otEmEdicao = null;

function editarOT(id) {
    const ot = ordensTrabalho.find(o => o.id === id);
    if (!ot) {
        alert('OT não encontrada!');
        return;
    }
    
    // Guardar ID para saber que está em modo edição
    otEmEdicao = id;
    
    // Preencher o formulário com os dados da OT
    document.getElementById('dataOT').value = ot.data ? ot.data.substring(0, 10) : '';
    document.getElementById('numeroOT').value = ot.numeroOT || '';
    document.getElementById('observacoes').value = ot.observacoes || '';

    // Tipo de Trabalho: garantir que o select está populado antes de atribuir
    const selectTipoTrab = document.getElementById('tipoTrabalho');
    if (selectTipoTrab) {
        carregarTiposTrabalho();
        selectTipoTrab.value = ot.tipoTrabalho || '';
    }

    // Tipo de Serviço: garantir que o select está populado antes de atribuir
    // (pode estar vazio se a página acabou de carregar)
    const valorServicoEl = document.getElementById('valorServico');
    const selectServico = document.getElementById('tipoServico');
    if (selectServico) {
        if (selectServico.options.length <= 1) {
            // Popular selects se ainda estiverem vazios
            if (typeof popularTodosServicos === 'function') popularTodosServicos();
        }
        // As options têm value = JSON.stringify({item, tipologia, ...})
        // ot.tipoServico guarda apenas o código (ex: "INST01")
        // Procurar a option cujo item corresponde ao código guardado
        let encontrou = false;
        for (let i = 0; i < selectServico.options.length; i++) {
            const opt = selectServico.options[i];
            if (!opt.value) continue;
            try {
                const svc = JSON.parse(opt.value);
                if (svc.item === ot.tipoServico) {
                    selectServico.selectedIndex = i;
                    encontrou = true;
                    break;
                }
            } catch (e) { /* ignorar options inválidas */ }
        }
        if (!encontrou) selectServico.value = '';
        // Disparar evento change para atualizar valor/categoria
        selectServico.dispatchEvent(new Event('change'));
        // Se o serviço não foi encontrado no select, restaurar o valor base guardado
        if (!encontrou && valorServicoEl) {
            const baseGuardado = (ot.valorServicoBase !== undefined) ? ot.valorServicoBase : 0;
            if (ot.valorServicoBase === undefined) {
                console.warn('[editarOT] valorServicoBase não guardado na OT id=' + ot.id + '; usando 0 como fallback.');
            }
            valorServicoEl.value = baseGuardado.toFixed(2);
        }
    }
    
    // Categoria
    const categoriaEl = document.getElementById('categoriaServico');
    if (categoriaEl) categoriaEl.value = ot.categoria || '';
    
    // Valor total (usa o valor total guardado na OT)
    const valorTotalEl = document.getElementById('valorTotal');
    if (valorTotalEl) valorTotalEl.value = (ot.valorServico !== undefined && ot.valorServico !== null) ? ot.valorServico.toFixed(2) : '';
    const valorLiquidoEl = document.getElementById('valorLiquidoTecnico');
    if (valorLiquidoEl) {
        const bruto = (ot.valorServico !== undefined && ot.valorServico !== null) ? (parseFloat(ot.valorServico) || 0) : 0;
        const liquido = aplicarDesconto(bruto);
        valorLiquidoEl.value = liquido.toFixed(2);
    }
    
    // Multiplicador
    const multiplicadorEl = document.getElementById('multiplicadorServico');
    if (multiplicadorEl) multiplicadorEl.value = ot.multiplicador || 'normal';
    
    // Checkboxes de prémios
    const checkSabado = document.getElementById('otSabado');
    const checkDomingo = document.getElementById('otDomingo');
    const checkFestivo = document.getElementById('otFestivo');
    const checkPremioFestivo = document.getElementById('otPremioFestivo');
    const checkForaHora = document.getElementById('otForaHora');
    if (checkSabado) checkSabado.checked = !!ot.otSabado;
    if (checkDomingo) checkDomingo.checked = !!ot.otDomingo;
    if (checkFestivo) checkFestivo.checked = !!ot.otFestivo;
    if (checkPremioFestivo) checkPremioFestivo.checked = !!(ot.otPremioFestivo || (parseFloat(ot.premioFestivoAplicado) || 0) > 0);
    if (checkForaHora) checkForaHora.checked = !!ot.otForaHora;
    const checkPagamentoIncerto = document.getElementById('otPagamentoIncerto');
    if (checkPagamentoIncerto) checkPagamentoIncerto.checked = ot.pagamentoIncerto === true;
    const campoHoraForaHora = document.getElementById('horaForaHora');
    if (campoHoraForaHora) {
        const horaSalva = String(ot.horaForaHora || '').trim();
        campoHoraForaHora.value = horaSalva || (ot.otForaHora ? obterHoraAtualHHMM() : '');
    }
    atualizarCampoHoraForaHora(false);
    
    // Equipamentos
    equipamentosTemp = ot.equipamentos ? [...ot.equipamentos] : [];
    atualizarListaEquipamentos();
    
    // Materiais usados
    materiaisTemp = ot.materiaisUsados ? [...ot.materiaisUsados] : [];
    atualizarListaMateriaisOT();

    // Fotos anexadas
    window.fotosOTAtual = Array.isArray(ot.fotos) ? [...ot.fotos] : [];
    const previewFotosEl = document.getElementById('previewFotosOT');
    if (previewFotosEl) {
        previewFotosEl.innerHTML = '';
        window.fotosOTAtual.forEach(item => {
            if (!item || !item.url) return;
            const card = document.createElement('div');
            card.style.cssText = 'position:relative; width:90px; height:90px; border-radius:8px; overflow:hidden; border:1px solid #ddd; background:#f5f5f5;';
            card.dataset.caminho = item.caminho || '';
            const img = document.createElement('img');
            img.src = item.url;
            img.style.cssText = 'width:100%; height:100%; object-fit:cover; display:block;';
            card.appendChild(img);
            const btnDel = document.createElement('button');
            btnDel.type = 'button';
            btnDel.textContent = '✕';
            btnDel.style.cssText = 'position:absolute; top:2px; right:2px; background:rgba(231,76,60,0.9); color:#fff; border:none; border-radius:50%; width:22px; height:22px; cursor:pointer; font-size:12px; line-height:1;';
            btnDel.onclick = async function () {
                try {
                    if (item.caminho && typeof window.removerFotoDaNuvem === 'function') {
                        await window.removerFotoDaNuvem(item.caminho);
                    }
                } catch {}
                window.fotosOTAtual = (window.fotosOTAtual || []).filter(f => f.caminho !== item.caminho);
                card.remove();
            };
            card.appendChild(btnDel);
            previewFotosEl.appendChild(card);
        });
    }

    // Adicionais
    adicionaisTemp = ot.adicionais ? [...ot.adicionais] : [];
    atualizarListaAdicionais();
    
    // Mudar botão de "Registrar" para "Atualizar"
    const btnSubmit = document.querySelector('#formOT button[type="submit"]');
    if (btnSubmit) {
        btnSubmit.textContent = '✏️ Atualizar OT';
        btnSubmit.style.background = 'linear-gradient(135deg, #f39c12, #e67e22)';
    }
    
    // Mostrar botão de cancelar edição
    mostrarBotaoCancelarEdicao();
    
    // Scroll para o topo do formulário
    document.getElementById('formOT').scrollIntoView({ behavior: 'smooth' });
    
    // Destacar que está em modo edição
    document.getElementById('formOT').style.boxShadow = '0 0 15px rgba(243, 156, 18, 0.5)';
}

function mostrarBotaoCancelarEdicao() {
    // Remover botão existente se houver
    const btnExistente = document.getElementById('btnCancelarEdicao');
    if (btnExistente) btnExistente.remove();
    
    // Criar botão de cancelar
    const btnCancelar = document.createElement('button');
    btnCancelar.type = 'button';
    btnCancelar.id = 'btnCancelarEdicao';
    btnCancelar.textContent = '❌ Cancelar Edição';
    btnCancelar.style.cssText = 'margin-left: 10px; padding: 12px 20px; background: #e74c3c; color: white; border: none; border-radius: 8px; cursor: pointer; font-weight: 600;';
    btnCancelar.onclick = cancelarEdicao;
    
    const btnSubmit = document.querySelector('#formOT button[type="submit"]');
    if (btnSubmit && btnSubmit.parentElement) {
        btnSubmit.parentElement.appendChild(btnCancelar);
    }
}

function cancelarEdicao() {
    otEmEdicao = null;
    limparFormulario();
    
    // Restaurar botão
    const btnSubmit = document.querySelector('#formOT button[type="submit"]');
    if (btnSubmit) {
        btnSubmit.textContent = '✅ Registrar OT';
        btnSubmit.style.background = '';
    }
    
    // Remover botão de cancelar
    const btnCancelar = document.getElementById('btnCancelarEdicao');
    if (btnCancelar) btnCancelar.remove();
    
    // Remover destaque
    document.getElementById('formOT').style.boxShadow = '';
}

function obterDescontoPercentual() {
    try {
        const mult = JSON.parse(localStorage.getItem('multiplicadores') || '{}');
        return parseFloat(mult.descontoPercentual) || 0;
    } catch { return 0; }
}

function aplicarDesconto(valor) {
    const pct = obterDescontoPercentual();
    if (!pct) return valor;
    return valor * (1 - pct / 100);
}

// (removed fallback submit hook which caused submission issues)

function atualizarResumos() {
    try { atualizarPainelInicial(); } catch (e) { console.warn('Painel inicial:', e); }
}

function filtrarPorMes() {
    const mes = document.getElementById('filtroMes').value;
    if (mes) {
        atualizarTabela(mes);
    } else {
        atualizarTabela();
    }
}

function aplicarFiltros() {
    const mesInput = document.getElementById('filtroMes').value;
    const categoria = document.getElementById('filtroCategoria').value;
    const diaSemanaFiltro = document.getElementById('filtroDiaSemana')?.value || '';
    
    // Se não selecionou mês, usar mês atual
    const mes = mesInput || getMesAtualISO();
    
    const tbody = document.getElementById('corpoTabela');
    tbody.innerHTML = '';
    
    let otsFiltradas = ordensTrabalho;
    
    // Filtro por mês (sempre aplica, usando mês atual como padrão)
    otsFiltradas = otsFiltradas.filter(ot => {
        const dataOT = new Date(ot.data);
        const mesAno = `${dataOT.getFullYear()}-${String(dataOT.getMonth() + 1).padStart(2, '0')}`;
        return mesAno === mes;
    });
    
    // Filtro por categoria
    if (categoria) {
        otsFiltradas = otsFiltradas.filter(ot => ot.categoria === categoria);
    }
    
    // Filtro por dia da semana (Sábado, Domingo, Festivo)
    if (diaSemanaFiltro) {
        otsFiltradas = otsFiltradas.filter(ot => {
            const dataOT = new Date(ot.data);
            const diaSemana = dataOT.getDay(); // 0 = Domingo, 6 = Sábado
            const isFestivo = ot.otFestivo === true;
            const isBonus = ot.otPremioFestivo === true || (parseFloat(ot.premioFestivoAplicado) || 0) > 0;
            
            switch (diaSemanaFiltro) {
                case 'sabado':
                    return diaSemana === 6;
                case 'domingo':
                    return diaSemana === 0;
                case 'bonus':
                    return isBonus;
                case 'festivo':
                    return isFestivo;
                case 'fds': // Fins de semana (Sábado + Domingo)
                    return diaSemana === 0 || diaSemana === 6;
                case 'especial': // Todos especiais (Sáb + Dom + Festivo)
                    return diaSemana === 0 || diaSemana === 6 || isFestivo || isBonus;
                case 'foraHora': // OT Fora de Hora
                    return ot.otForaHora === true;
                default:
                    return true;
            }
        });
    }
    
    if (otsFiltradas.length === 0) {
        tbody.innerHTML = '<tr class="empty-state"><td colspan="7">Nenhuma ordem de trabalho encontrada neste mês</td></tr>';
        return;
    }
    
    ordemExibicaoOTs(otsFiltradas).forEach(ot => {
        const tr = document.createElement('tr');
        const data = new Date(ot.data);
        
        // Identificar se é dia especial para destacar na tabela
        const diaSemana = data.getDay();
        const isFestivo = ot.otFestivo === true;
        const isBonus = ot.otPremioFestivo === true || (parseFloat(ot.premioFestivoAplicado) || 0) > 0;
        const isForaHora = ot.otForaHora === true;
        let badgeDia = '';
        if (isFestivo) {
            badgeDia = '<span style="background:#9c27b0;color:#fff;padding:2px 6px;border-radius:4px;font-size:10px;margin-left:5px;">🎉 FESTIVO</span>';
        }
        if (isBonus) {
            badgeDia += '<span style="background:#8e44ad;color:#fff;padding:2px 6px;border-radius:4px;font-size:10px;margin-left:5px;">🎁 BÔNUS</span>';
        }
        if (diaSemana === 0) {
            badgeDia += '<span style="background:#e91e63;color:#fff;padding:2px 6px;border-radius:4px;font-size:10px;margin-left:5px;">DOM</span>';
        } else if (diaSemana === 6) {
            badgeDia += '<span style="background:#ff9800;color:#fff;padding:2px 6px;border-radius:4px;font-size:10px;margin-left:5px;">SÁB</span>';
        }
        if (isForaHora) {
            badgeDia += '<span style="background:#2196f3;color:#fff;padding:2px 6px;border-radius:4px;font-size:10px;margin-left:5px;">⏱️ FORA HORA</span>';
        }

        const tipoLabel = formatarTipoTrabalho(ot.tipoTrabalho);
        const tipoCell = tipoLabel || '-';

        const tipologiaTexto = ot.tipologia || '-';
        const servicoCell = `<small>${tipologiaTexto}</small>`;
        
        tr.innerHTML = `
            <td>${data.toLocaleDateString('pt-BR')}${badgeDia}</td>
            <td><strong>${ot.numeroOT}</strong></td>
            <td>${tipoCell}</td>
            <td><small>${ot.adicional ? ot.adicional : '-'}</small></td>
            <td>${servicoCell}</td>
            <td><strong style="color: #27ae60;">€ ${ot.valorServico.toFixed(2)}</strong></td>
            <td>
                <button class="btn-edit" onclick="editarOT(${ot.id})" title="Editar">✏️</button>
                <button class="btn-delete" onclick="deletarOT(${ot.id})" title="Excluir">🗑️</button>
            </td>
        `;
        
        tbody.appendChild(tr);
    });
}

// Pesquisar por MAC
function pesquisarPorMAC() {
    const termo = document.getElementById('pesquisaMAC').value.toLowerCase().trim();
    const tbody = document.getElementById('corpoTabela');
    tbody.innerHTML = '';
    
    if (!termo) {
        aplicarFiltros();
        return;
    }
    
    const textoOT = ot => {
        const eqs = (ot.equipamentos || []).map(eq => typeof eq === 'string' ? eq : (eq && eq.mac) || '');
        const mats = (ot.materiaisUsados || []).flatMap(mu => [mu.nome, ...(mu.seriais || [])]);
        return [JSON.stringify(ot), ot.numeroOT, ot.macEquipamento, ot.observacoes, ot.tipologia, ot.categoria, ot.adicional,
            formatarTipoTrabalho(ot.tipoTrabalho), ot.data, new Date(ot.data).toLocaleDateString('pt-BR'),
            ...eqs, ...mats].filter(Boolean).join(' | ').toLowerCase();
    };
    const resultados = ordensTrabalho.filter(ot => textoOT(ot).includes(termo));
    
    if (resultados.length === 0) {
        tbody.innerHTML = '<tr class="empty-state"><td colspan="7">Nenhuma OT encontrada</td></tr>';
        return;
    }
    
    ordemExibicaoOTs(resultados).forEach(ot => {
        const tr = document.createElement('tr');
        const data = new Date(ot.data);
        
        const eqTexto = ot.equipamentos && ot.equipamentos.length > 0
            ? ot.equipamentos.map(eq => typeof eq === 'string' ? eq : eq.mac).join(', ') : '';
        const matchSerial = (ot.materiaisUsados || []).flatMap(mu => mu.seriais || []).filter(s => s.toLowerCase().includes(termo));
        const matchExtra = matchSerial.length ? `<br><small>🔢 ${matchSerial.join(', ')}</small>` : '';
        const equipamentosTexto = eqTexto
            ? eqTexto.split(', ').map(codigo => codigo.toLowerCase().includes(termo)
                ? `<mark style="background: yellow;">${codigo}</mark>` : codigo).join(', ')
            : (ot.macEquipamento || '-');

        const tipoLabel = formatarTipoTrabalho(ot.tipoTrabalho);
        const tipoCell = tipoLabel || '-';

        const tipologiaTexto = ot.tipologia || '-';
        const servicoCell = `<small>${tipologiaTexto}</small>${eqTexto ? `<br><small>📟 ${equipamentosTexto}</small>` : ''}${matchExtra}`;

        const diaSemana = data.getDay();
        const isFestivo = ot.otFestivo === true;
        const isForaHora = ot.otForaHora === true;
        let badgeDia = '';
        if (isFestivo) {
            badgeDia = '<span style="background:#9c27b0;color:#fff;padding:2px 6px;border-radius:4px;font-size:10px;margin-left:5px;">🎉 FESTIVO</span>';
        } else if (diaSemana === 0) {
            badgeDia = '<span style="background:#e91e63;color:#fff;padding:2px 6px;border-radius:4px;font-size:10px;margin-left:5px;">DOM</span>';
        } else if (diaSemana === 6) {
            badgeDia = '<span style="background:#ff9800;color:#fff;padding:2px 6px;border-radius:4px;font-size:10px;margin-left:5px;">SÁB</span>';
        }
        if (isForaHora) {
            badgeDia += '<span style="background:#2196f3;color:#fff;padding:2px 6px;border-radius:4px;font-size:10px;margin-left:5px;">⏱️ FORA HORA</span>';
        }
        
        tr.innerHTML = `
            <td>${data.toLocaleDateString('pt-BR')}${badgeDia}</td>
            <td><strong>${ot.numeroOT}</strong></td>
            <td>${tipoCell}</td>
            <td><small>${ot.adicional ? ot.adicional : '-'}</small></td>
            <td>${servicoCell}</td>
            <td><strong style="color: #27ae60;">€ ${ot.valorServico.toFixed(2)}</strong></td>
            <td>
                <button class="btn-edit" onclick="editarOT(${ot.id})" title="Editar">✏️</button>
                <button class="btn-delete" onclick="deletarOT(${ot.id})" title="Excluir">🗑️</button>
            </td>
        `;
        
        tbody.appendChild(tr);
    });
}

// Retorna exatamente as OTs visíveis na tabela (mesmo critério de filtros).
// Isso garante que o PDF "Ordens de Trabalho Registradas" gere somente o que está adicionado/visível,
// e nunca recupere OTs apagadas que possam ter ficado em cache/histórico.
function obterOTsVisiveisNaTabela() {
    // Fonte de verdade: dados atuais em memória + filtros ativos na UI.
    // Evita divergências quando a tabela HTML não refletiu 100% alguma alteração.
    const mesInput = document.getElementById('filtroMes')?.value || '';
    const categoria = document.getElementById('filtroCategoria')?.value || '';
    const diaSemanaFiltro = document.getElementById('filtroDiaSemana')?.value || '';
    const termoMAC = (document.getElementById('pesquisaMAC')?.value || '').toLowerCase().trim();

    const mes = mesInput || getMesAtualISO();
    let otsFiltradas = Array.isArray(ordensTrabalho) ? [...ordensTrabalho] : [];

    // Filtro por mês (padrão mês atual)
    otsFiltradas = otsFiltradas.filter(ot => {
        const dataOT = new Date(ot.data);
        const mesAno = `${dataOT.getFullYear()}-${String(dataOT.getMonth() + 1).padStart(2, '0')}`;
        return mesAno === mes;
    });

    // Filtro por categoria
    if (categoria) {
        otsFiltradas = otsFiltradas.filter(ot => ot.categoria === categoria);
    }

    // Filtro por dia da semana / tipo especial
    if (diaSemanaFiltro) {
        otsFiltradas = otsFiltradas.filter(ot => {
            const dataOT = new Date(ot.data);
            const diaSemana = dataOT.getDay();
            const isFestivo = ot.otFestivo === true;
            const isBonus = ot.otPremioFestivo === true || (parseFloat(ot.premioFestivoAplicado) || 0) > 0;

            switch (diaSemanaFiltro) {
                case 'sabado':
                    return diaSemana === 6;
                case 'domingo':
                    return diaSemana === 0;
                case 'bonus':
                    return isBonus;
                case 'festivo':
                    return isFestivo;
                case 'fds':
                    return diaSemana === 0 || diaSemana === 6;
                case 'especial':
                    return diaSemana === 0 || diaSemana === 6 || isFestivo || isBonus;
                case 'foraHora':
                    return ot.otForaHora === true;
                default:
                    return true;
            }
        });
    }

    // Filtro por pesquisa MAC (quando ativo)
    if (termoMAC) {
        otsFiltradas = otsFiltradas.filter(ot => {
            if (ot.equipamentos && ot.equipamentos.length > 0) {
                return ot.equipamentos.some(eq => {
                    const codigo = typeof eq === 'string' ? eq : eq.mac;
                    return (codigo || '').toLowerCase().includes(termoMAC);
                });
            }
            if (ot.macEquipamento) {
                return ot.macEquipamento.toLowerCase().includes(termoMAC);
            }
            return false;
        });
    }

    return otsFiltradas;
}

function garantirAutoTablePronto(doc) {
    // Alguns ambientes mobile/PWA falham ao expor o plugin como doc.autoTable.
    // Este helper tenta resolver e permite fallback para texto simples.
    try {
        if (doc && typeof doc.autoTable === 'function') return true;
        if (window.jspdf && window.jspdf.jsPDF && typeof window.jspdf.jsPDF === 'function') {
            // Tenta pegar o plugin via namespace global (padrão do jspdf-autotable)
            if (window.jspdf.jsPDF && window.jspdf.jsPDF.API && typeof window.jspdf.jsPDF.API.autoTable === 'function') {
                doc.autoTable = window.jspdf.jsPDF.API.autoTable;
                return true;
            }
        }
        if (window.jspdf && typeof window.jspdf.autoTable === 'function') {
            doc.autoTable = window.jspdf.autoTable;
            return true;
        }
        if (typeof window.autoTable === 'function') {
            doc.autoTable = (...args) => window.autoTable(doc, ...args);
            return true;
        }
    } catch (e) {
        console.warn('Falha ao preparar autoTable:', e);
    }
    return false;
}

function normalizarTextoPDF(valor) {
    if (valor === undefined || valor === null) return '';
    return String(valor)
        .replace(/[•·]/g, '-')
        .replace(/[\u{1F300}-\u{1FAFF}]/gu, '')
        .replace(/[^\x20-\x7EÀ-ÿ€]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function formatarEuroPDF(valor) {
    const n = parseFloat(valor) || 0;
    const moeda = localStorage.getItem('appMoeda') || '€';
    return `${moeda} ${n.toFixed(2).replace('.', ',')}`;
}

function obterOpcoesPremioMarcadas(ot, { incluirForaHora = false } = {}) {
    const opcoes = [];
    if ((parseFloat(ot?.premioSabadoAplicado) || 0) > 0 || ot?.otSabado) opcoes.push('Sábado');
    if ((parseFloat(ot?.premioDomingoAplicado) || 0) > 0 || ot?.otDomingo) opcoes.push('Domingo');
    if (ot?.otFestivo) opcoes.push('Festivo');
    if ((parseFloat(ot?.premioFestivoAplicado) || 0) > 0 || ot?.otPremioFestivo) opcoes.push('Bônus');

    if (incluirForaHora && ot?.otForaHora) {
        const hora = String(ot?.horaForaHora || '').trim();
        opcoes.push(hora ? `Fora Hora (${hora})` : 'Fora Hora');
    }

    return opcoes;
}

function gerarPDFResumoMensal() {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF('landscape');
    const ots = obterOTsVisiveisNaTabela();
    if (!ots.length) {
        alert('Nenhuma OT para o resumo com os filtros atuais.');
        return;
    }

    const mes = document.getElementById('filtroMes')?.value || getMesAtualISO();
    const periodo = new Date(mes + '-01').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
    const valorOT = (ot) => parseFloat(ot.valorServico) || 0;

    const porCategoria = {};
    const porDia = {};
    const otsIncertasResumo = ots.filter(ot => ot.pagamentoIncerto === true);
    ots.filter(ot => ot.pagamentoIncerto !== true).forEach(ot => {
        const cat = normalizarTextoPDF(ot.categoria) || 'Sem categoria';
        porCategoria[cat] = porCategoria[cat] || { qtd: 0, total: 0 };
        porCategoria[cat].qtd++;
        porCategoria[cat].total += valorOT(ot);

        const dia = new Date(ot.data).getDate();
        porDia[dia] = (porDia[dia] || 0) + valorOT(ot);
    });

    const total = ots.filter(ot => ot.pagamentoIncerto !== true).reduce((s, ot) => s + valorOT(ot), 0);
    const diasTrabalhados = Object.keys(porDia).length;

    doc.setFillColor(31, 41, 55);
    doc.roundedRect(10, 8, 277, 22, 3, 3, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.text('Resumo Mensal', 16, 18);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.text(`Período: ${periodo}`, 16, 25);
    doc.text(`Gerado em: ${new Date().toLocaleString('pt-BR')}`, 208, 25);

    doc.setTextColor(33, 33, 33);
    doc.setFontSize(11);
    doc.text(`OTs: ${ots.length}   |   Dias trabalhados: ${diasTrabalhados}   |   Total: ${formatarEuroPDF(total)}   |   Média/dia: ${formatarEuroPDF(diasTrabalhados ? total / diasTrabalhados : 0)}`, 14, 40);
    if (otsIncertasResumo.length > 0) {
        doc.setTextColor(183, 28, 28);
        doc.setFont('helvetica', 'bold');
        doc.text(`⚠️ Incertas (fora do total): ${otsIncertasResumo.length} ordem(ns) · ${formatarEuroPDF(otsIncertasResumo.reduce((s, ot) => s + valorOT(ot), 0))}`, 14, 46);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(33, 33, 33);
    }

    const linhas = Object.entries(porCategoria)
        .sort((a, b) => b[1].total - a[1].total)
        .map(([cat, d]) => [cat, d.qtd, formatarEuroPDF(d.total)]);

    let yGrafico = 54;
    if (typeof doc.autoTable === 'function' || garantirAutoTablePronto(doc)) {
        doc.autoTable({
            startY: otsIncertasResumo.length > 0 ? 52 : 46,
            head: [['Categoria', 'OTs', 'Total']],
            body: linhas,
            theme: 'striped',
            headStyles: { fillColor: [31, 41, 55] },
            styles: { fontSize: 9 },
            margin: { left: 14, right: 150 }
        });
        yGrafico = Math.max(doc.lastAutoTable.finalY + 10, 54);
    }

    // Gráfico de barras: valor por dia, à direita da tabela
    const gx = 150, gy = 50, gw = 130, gh = 70;
    const dias = Object.keys(porDia).map(Number).sort((a, b) => a - b);
    const max = Math.max(...dias.map(d => porDia[d]), 1);
    const largura = gw / dias.length;
    doc.setFontSize(9);
    doc.text('Valor por dia', gx, gy - 3);
    doc.setDrawColor(150);
    doc.line(gx, gy + gh, gx + gw, gy + gh);
    dias.forEach((d, i) => {
        const h = (porDia[d] / max) * gh;
        doc.setFillColor(59, 130, 246);
        doc.rect(gx + i * largura + 1, gy + gh - h, Math.max(largura - 2, 1), h, 'F');
        if (dias.length <= 31) {
            doc.setFontSize(6);
            doc.text(String(d), gx + i * largura + largura / 2, gy + gh + 4, { align: 'center' });
        }
    });

    doc.save(`resumo-mensal-${mes}.pdf`);
}

function gerarPDF(comDesconto = false) {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF('landscape'); // Modo paisagem para mais colunas

    const temAutoTable = garantirAutoTablePronto(doc);
    
    const mesAtual = document.getElementById('filtroMes').value ||
                     `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;

    // IMPORTANTE: este PDF deve refletir exatamente o que está na tabela (após apagar, filtrar, etc)
    const categoriaFiltro = document.getElementById('filtroCategoria').value;
    const diaSemanaFiltro = document.getElementById('filtroDiaSemana')?.value || '';
    
    // Mapeamento do filtro de dia para texto legível
    const diaSemanaTexto = {
        'sabado': 'Sábados',
        'domingo': 'Domingos',
        'bonus': 'Bônus',
        'festivo': 'Festivos',
        'fds': 'Fins de Semana',
        'especial': 'Dias Especiais (Sáb+Dom+Festivo+Bônus)',
        'foraHora': 'OT Fora de Hora'
    };

    let otsMes = obterOTsVisiveisNaTabela();
    const periodoLabel = new Date(mesAtual + '-01').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });

    // Cabeçalho visual moderno
    doc.setFillColor(31, 41, 55);
    doc.roundedRect(10, 8, 277, 28, 3, 3, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(18);
    doc.text('Relatório de Produção - OTs', 16, 20);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.text(`Período: ${periodoLabel}`, 16, 27);
    doc.text(`Gerado em: ${new Date().toLocaleString('pt-BR')}`, 208, 27);

    // Mostrar filtros aplicados em "chips"
    let filtrosTexto = [];
    if (categoriaFiltro) filtrosTexto.push(`Categoria: ${categoriaFiltro}`);
    if (diaSemanaFiltro) filtrosTexto.push(`Dias: ${diaSemanaTexto[diaSemanaFiltro] || diaSemanaFiltro}`);

    let yInicioTabela = 44;
    if (filtrosTexto.length > 0) {
        let xChip = 14;
        const yChip = 34;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        filtrosTexto.forEach((txt) => {
            const label = ` ${txt} `;
            const largura = Math.min(100, doc.getTextWidth(label) + 6);
            if (xChip + largura > 285) return;
            doc.setFillColor(239, 246, 255);
            doc.setDrawColor(147, 197, 253);
            doc.roundedRect(xChip, yChip - 4.6, largura, 7, 2, 2, 'FD');
            doc.setTextColor(30, 64, 175);
            doc.text(label, xChip + 2, yChip);
            xChip += largura + 4;
        });
        yInicioTabela = 42;
    }
    doc.setTextColor(33, 33, 33);
    
    // Tabela — espelha exactamente o que está visível em "Ordens de Trabalho"
    const tableData = otsMes.flatMap(ot => {
        // Equipamentos (omitir coluna se todos vazios — tratado depois com hasEquip)
        const equipamentos = normalizarTextoPDF(window.DocumentoOT
            ? window.DocumentoOT.unirEquipamentos(ot.equipamentos, ot.macEquipamento ? [ot.macEquipamento] : []).join(', ')
            : '');
        const materiais = normalizarTextoPDF(window.DocumentoOT
            ? window.DocumentoOT.unirMateriais(ot.materiaisUsados).join(', ')
            : '');

        // Adicionais (novo layout: cada adicional em linha própria abaixo da OT)
        const normalizarCodigoServico = (texto) => {
            const bruto = normalizarTextoPDF(texto || '').toUpperCase();
            if (!bruto) return '';

            // Remove ruídos de encoding e qualquer caractere não alfanumérico
            const semRuido = bruto
                .replace(/[^A-Z0-9]+/g, '')
                .trim();

            // Corrigir padrões com separadores (ex: "A D I C 0 1" -> "ADIC01")
            return semRuido;
        };

        const obterNomeLegivelServico = (texto) => {
            const bruto = normalizarTextoPDF(texto || '').trim();
            if (!bruto) return '';

            const codigoNormalizado = normalizarCodigoServico(bruto);

            // Se não parecer código, já está legível
            if (!/^[A-Z]{2,}\d+$/i.test(codigoNormalizado)) return bruto;

            try {
                if (typeof getServicoInfo === 'function') {
                    const info = getServicoInfo(codigoNormalizado);
                    if (info) {
                        const nome = normalizarTextoPDF(info.descricao || info.nome || info.tipologia || info.item || '');
                        if (nome && !/^[A-Z]{2,}\d+$/i.test(nome)) return nome;
                    }
                }
            } catch (e) {}

            return bruto;
        };

        const codigoParaNome = (codigo) => {
            const chave = normalizarCodigoServico(codigo || '');
            if (!chave) return '';

            const candidatos = [];
            try {
                const tabelas = JSON.parse(localStorage.getItem('tabelasCustomizadas') || '{}');
                candidatos.push(...(tabelas.adicionais || []), ...(tabelas.instalacoes || []), ...(tabelas.avarias || []));
            } catch (e) {}
            try {
                if (typeof carregarServicosCustomizados === 'function') {
                    candidatos.push(...carregarServicosCustomizados());
                }
            } catch (e) {}
            if (window.servicosCustomizados && typeof window.servicosCustomizados === 'object') {
                candidatos.push(...Object.values(window.servicosCustomizados));
            }

            const item = candidatos.find(s => normalizarCodigoServico(s?.codigo || s?.item || '') === chave);
            if (!item) return '';
            const nome = normalizarTextoPDF(item.descricao || item.tipologia || item.nome || '');
            return (nome && !/^[A-Z]{2,}\d+$/i.test(nome)) ? nome : '';
        };

        const adicionaisLista = [];
        if (Array.isArray(ot.adicionais) && ot.adicionais.length > 0) {
            ot.adicionais.forEach(a => {
                const descricaoSalva = (typeof a === 'object')
                    ? normalizarTextoPDF(a.tipologia || a.descricao || a.nome || a.titulo || '')
                    : '';
                const codigoObj = typeof a === 'string' ? a : (a.item || a.codigo || '');
                const nomeDaTabela = codigoParaNome(codigoObj);
                const nome = (descricaoSalva && !/^ADIC\d+$/i.test(descricaoSalva))
                    ? descricaoSalva
                    : (nomeDaTabela || normalizarTextoPDF(codigoObj));
                const valor = (typeof a === 'object') ? (parseFloat(a.valor) || 0) : 0;
                if (!nome) return;
                adicionaisLista.push({ nome, valor });
            });
        } else if (ot.adicional && String(ot.adicional).trim() && String(ot.adicional).trim() !== '-') {
            String(ot.adicional)
                .split(',')
                .map(t => {
                    const tLimpo = normalizarTextoPDF(t || '').trim();
                    const nomeMapeado = codigoParaNome(tLimpo);
                    return obterNomeLegivelServico(nomeMapeado || tLimpo);
                })
                .filter(Boolean)
                .forEach(nome => adicionaisLista.push({ nome, valor: 0 }));
        }

        // Indicador de dia especial
        const dataOT = new Date(ot.data);
        const diaSemana = dataOT.getDay();
        const isFestivo = ot.otFestivo === true;
        let diaIndicador = '';
        if (isFestivo) diaIndicador = ' (FEST)';
        else if (diaSemana === 0) diaIndicador = ' (DOM)';
        else if (diaSemana === 6) diaIndicador = ' (SAB)';

        // Tipo de Trabalho + Tipo de Serviço (espelha as duas colunas da tabela)
        const tipoTrabalhoTexto = normalizarTextoPDF(formatarTipoTrabalho(ot.tipoTrabalho).replace(/[🔧⚙️📦🔌]/g, '').trim());
        const tipoServicoTexto  = normalizarTextoPDF(ot.tipologia || ot.tipoServico || '-');

        const linhaPrincipal = {
            data:        dataOT.toLocaleDateString('pt-BR') + diaIndicador,
            ot:          normalizarTextoPDF(ot.numeroOT || '-') + (ot.pagamentoIncerto === true ? ' ⚠️ INCERTA' : ''),
            pagamentoIncerto: ot.pagamentoIncerto === true,
            tipoTrab:    tipoTrabalhoTexto || '-',
            tipoServ:    tipoServicoTexto,
            adicionais:  adicionaisLista.length > 0 ? `Possui ${adicionaisLista.length} adicional(is)` : '',
            equipamentos,
            materiais,
            observacoes: normalizarTextoPDF(ot.observacoes || ''),
            valor:       formatarEuroPDF(ot.valorServico),
            valorLiquido: formatarEuroPDF(aplicarDesconto(parseFloat(ot.valorServico) || 0)),
            isAdicionalRow: false
        };

        // Linha do adicional: só o equipamento desse adicional. No adicional
        // STB/Deco/4K/Infinity (6,50) entra o serial/MAC/CAID do STB; sem
        // número na foto, fica em branco — nunca o serial/MAC do router
        // repetido nem texto no lugar do número.
        const equipamentosLista = (ot.equipamentos && ot.equipamentos.length > 0)
            ? ot.equipamentos.map(eq => (typeof eq === 'string') ? eq : (eq.mac || '')).filter(Boolean)
            : (ot.macEquipamento ? [ot.macEquipamento] : []);
        const equipamentosCategorias = ot.equipamentosCategorias || {};
        const equipamentoDoAdicional = (add) => window.DocumentoOT
            ? normalizarTextoPDF(window.DocumentoOT.equipamentoDoAdicional(ot, add))
            : '';

        const linhasAdicionais = adicionaisLista.map(add => ({
            data:        '',
            ot:          normalizarTextoPDF(ot.numeroOT || '-') + (ot.pagamentoIncerto === true ? ' ⚠️ INCERTA' : ''),
            pagamentoIncerto: ot.pagamentoIncerto === true,
            tipoTrab:    'Adicional',
            tipoServ:    add.nome,
            adicionais:  add.valor > 0 ? `Valor do adicional: ${formatarEuroPDF(add.valor)}` : 'Valor do adicional: incluído',
            equipamentos: equipamentoDoAdicional(add),
            materiais: '',
            observacoes: '',
            valor:       add.valor > 0 ? formatarEuroPDF(add.valor) : '',
            valorLiquido: add.valor > 0 ? formatarEuroPDF(aplicarDesconto(add.valor)) : '',
            isAdicionalRow: true
        }));

        return [linhaPrincipal, ...linhasAdicionais];
    });

    // Verificar se alguma OT tem equipamentos ou observações (só incluir colunas se existirem dados)
    const hasEquip  = tableData.some(r => r.equipamentos);
    const hasMat    = tableData.some(r => r.materiais);
    const hasObs    = tableData.some(r => r.observacoes);
    const hasAdic   = tableData.some(r => r.adicionais);

    // Construir colunas dinâmicas
    const head = ['Data', 'OT', 'Tipo de Trabalho', 'Tipo de Serviço'];
    if (hasAdic)  head.push('Adicionais');
    if (hasEquip) head.push('Equipamentos');
    if (hasMat)   head.push('Materiais');
    if (hasObs)   head.push('Observações');
    head.push('Valor');
    head.push('Líquido');

    const body = tableData.map(r => {
        const row = [r.data, r.ot, r.tipoTrab, r.tipoServ];
        if (hasAdic)  row.push(r.adicionais);
        if (hasEquip) row.push(r.equipamentos);
        if (hasMat)   row.push(r.materiais);
        if (hasObs)   row.push(r.observacoes);
        row.push(r.valor);
        row.push(r.valorLiquido || '');
        return row;
    });

    // Larguras das colunas (total ~270mm em landscape A4)
    const colWidths = {};
    let col = 0;
    colWidths[col++] = { cellWidth: 22 }; // Data
    colWidths[col++] = { cellWidth: 18 }; // OT
    colWidths[col++] = { cellWidth: 25 }; // Tipo de Trabalho
    colWidths[col++] = { cellWidth: 36 }; // Tipo de Serviço
    if (hasAdic)  colWidths[col++] = { cellWidth: 30 }; // Adicionais
    if (hasEquip) colWidths[col++] = { cellWidth: 32 }; // Equipamentos
    if (hasMat)   colWidths[col++] = { cellWidth: 38 }; // Materiais
    if (hasObs)   colWidths[col++] = { cellWidth: 32 }; // Observações
    colWidths[col++] = { cellWidth: 21, fontStyle: 'bold' }; // Valor
    colWidths[col++] = { cellWidth: 21, fontStyle: 'bold' }; // Líquido
    
    if (temAutoTable) {
        doc.autoTable({
            startY: yInicioTabela,
            head: [head],
            body,
            theme: 'striped',
            headStyles: {
                fillColor: [55, 65, 81],
                textColor: [255, 255, 255],
                fontStyle: 'bold',
                fontSize: 8.5
            },
            alternateRowStyles: { fillColor: [249, 250, 251] },
            styles: {
                fontSize: 8,
                overflow: 'linebreak',
                cellPadding: 2.2,
                lineColor: [229, 231, 235],
                lineWidth: 0.1,
                textColor: [31, 41, 55]
            },
            columnStyles: colWidths,
            didParseCell: (data) => {
                const rowMeta = tableData[data.row.index];
                if (rowMeta?.isAdicionalRow) {
                    data.cell.styles.fillColor = [239, 246, 255];
                    data.cell.styles.textColor = [30, 64, 175];
                    data.cell.styles.fontStyle = 'italic';
                }
                if (rowMeta?.pagamentoIncerto) {
                    data.cell.styles.fillColor = [255, 235, 238];
                    if (data.column.index === 1) {
                        data.cell.styles.textColor = [183, 28, 28];
                        data.cell.styles.fontStyle = 'bold';
                    }
                }
            }
        });
    } else {
        doc.setFontSize(10);
        doc.text('Tabela não suportada neste dispositivo (autoTable indisponível).', 14, yInicioTabela + 4);
    }
    
    // Resumo (pagamento incerto fora de todos os totais)
    const otsCertas = otsMes.filter(ot => ot.pagamentoIncerto !== true);
    const totalValor = otsCertas.reduce((sum, ot) => sum + (parseFloat(ot.valorServico) || 0), 0);
    
    // SÁBADOS, DOMINGOS E FESTIVOS TRABALHADOS + PLUS (1x por dia)
    const multiplicadoresPDF = typeof obterMultiplicadores === 'function'
        ? obterMultiplicadores()
        : JSON.parse(localStorage.getItem('multiplicadores') || '{}');
    const resumoDias = window.DocumentoOT
        ? window.DocumentoOT.resumoDiasEspeciais(otsMes, premiosFestivosPorDia, multiplicadoresPDF)
        : { dias: [], totalPlus: 0 };
    const diasPremio = resumoDias.dias.map(d => d.dataISO);
    const totalPremiosSaida = (() => {
        const porDia = {};
        otsCertas.forEach(ot => {
            const totalDia = (parseFloat(ot.premioSabadoAplicado) || 0) +
                (parseFloat(ot.premioDomingoAplicado) || 0) +
                (parseFloat(ot.premioFestivoAplicado) || 0);
            const dataISO = getDataISO(ot.data);
            if (totalDia > (porDia[dataISO] || 0)) porDia[dataISO] = totalDia;
        });
        return Object.values(porDia).reduce((sum, v) => sum + v, 0);
    })();

    // BÔNUS POR OT FORA DE HORA — soma por OT individual
    const totalBonusForaHora = otsCertas.reduce((sum, ot) => sum + (parseFloat(ot.bonusForaHoraAplicado) || 0), 0);
    const otsForaHora = otsCertas.filter(ot => ot.otForaHora && (parseFloat(ot.bonusForaHoraAplicado) || 0) > 0);
    
    const totalPontos = otsCertas.reduce((sum, ot) => {
        const pServ = parseFloat(ot.pontosServico) || 0;
        const pAdd = parseFloat(ot.pontosAdicional) || 0;
        return sum + pServ + pAdd;
    }, 0);
    
    let finalY = (temAutoTable && doc.lastAutoTable && doc.lastAutoTable.finalY)
        ? (doc.lastAutoTable.finalY + 10)
        : (filtrosTexto.length > 0 ? 60 : 55);

    const iniciarNovaSecao = (titulo) => {
        doc.addPage('landscape');
        doc.setFillColor(243, 244, 246);
        doc.roundedRect(10, 8, 277, 18, 3, 3, 'F');
        doc.setTextColor(31, 41, 55);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(13);
        doc.text(titulo, 14, 19);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.text(`Período: ${periodoLabel}`, 210, 19);
        return 32;
    };

    // Linha divisória antes dos resumos
    doc.setDrawColor(209, 213, 219);
    doc.setLineWidth(0.3);
    doc.line(14, finalY - 4, 282, finalY - 4);

    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.text(`Total de OTs: ${otsMes.length}`, 14, finalY);
    doc.text(`Total de Pontos: ${totalPontos.toFixed(1)}`, 62, finalY);
    
    // Mostrar prémios de saída se houver
    if (diasPremio.length > 0) {
        finalY = iniciarNovaSecao('Sábados, Domingos e Festivos Trabalhados');
        doc.setFontSize(11);
        doc.setFont('helvetica', 'normal');
        doc.text(`Plus/incentivo (1x por dia): ${formatarEuroPDF(resumoDias.totalPlus)}`, 14, finalY);

        // Tabela separada: Data + Tipo + Valor (1x por dia)
        const tablePremios = resumoDias.dias.map(d => [
            d.data,
            d.tipo || '-',
            d.ordens,
            formatarEuroPDF(d.plus)
        ]);

        if (temAutoTable) {
            doc.autoTable({
                startY: finalY + 4,
                head: [['Data', 'Tipo', 'OTs', 'Plus/incentivo']],
                body: tablePremios,
                theme: 'striped',
                headStyles: { fillColor: [79, 70, 229], textColor: [255, 255, 255] },
                alternateRowStyles: { fillColor: [245, 243, 255] },
                styles: { fontSize: 9, textColor: [31, 41, 55] },
                columnStyles: {
                    0: { cellWidth: 30 },
                    1: { cellWidth: 45 },
                    2: { cellWidth: 20 },
                    3: { cellWidth: 35, fontStyle: 'bold' }
                }
            });
            finalY = doc.lastAutoTable.finalY + 8;
        } else {
            // Fallback sem tabela: listar datas/valores como texto
            let y = finalY + 8;
            doc.setFontSize(10);
            doc.text('Sábados, domingos e festivos trabalhados:', 14, y);
            y += 6;
            resumoDias.dias.forEach(d => {
                doc.text(`${d.data} (${d.tipo || '-'} | ${d.ordens} OT(s)) - ${formatarEuroPDF(d.plus)}`, 14, y);
                y += 5;
            });
            finalY = y;
        }
    } else {
        finalY = finalY + 14;
    }

    // Mostrar bônus OT Fora de Hora se houver
    if (totalBonusForaHora > 0) {
        finalY = iniciarNovaSecao('Resumo de Bônus Fora de Hora');
        doc.setFontSize(11);
        doc.setFont('helvetica', 'normal');
        doc.text(`⏱️ Bônus Fora de Hora (${otsForaHora.length} OTs): € ${totalBonusForaHora.toFixed(2)}`, 14, finalY);

        const tableForaHora = otsForaHora.map(ot => [
            formatarDataBRFromISODate(getDataISO(ot.data)),
            ot.numeroOT || '-',
            String(ot.horaForaHora || '').trim() || '-',
            formatarEuroPDF(parseFloat(ot.bonusForaHoraAplicado) || 0)
        ]);

        if (temAutoTable) {
            doc.autoTable({
                startY: finalY + 4,
                head: [['Data', 'OT', 'Hora', 'Bônus Fora Hora']],
                body: tableForaHora,
                theme: 'striped',
                headStyles: { fillColor: [3, 105, 161], textColor: [255, 255, 255] },
                alternateRowStyles: { fillColor: [239, 246, 255] },
                styles: { fontSize: 9, textColor: [31, 41, 55] },
                columnStyles: {
                    0: { cellWidth: 30 },
                    1: { cellWidth: 30 },
                    2: { cellWidth: 20 },
                    3: { cellWidth: 35, fontStyle: 'bold' }
                }
            });
            finalY = doc.lastAutoTable.finalY + 8;
        } else {
            let y = finalY + 8;
            doc.setFontSize(10);
            otsForaHora.forEach(ot => {
                const hora = String(ot.horaForaHora || '').trim() || '-';
                doc.text(`${formatarDataBRFromISODate(getDataISO(ot.data))} OT ${ot.numeroOT || '-'} (${hora}) - ${formatarEuroPDF(parseFloat(ot.bonusForaHoraAplicado) || 0)}`, 14, y);
                y += 5;
            });
            finalY = y;
        }
    }

    finalY = iniciarNovaSecao('Resumo Financeiro Final');

    doc.setFontSize(14);
    doc.setFont('helvetica', 'bold');
    const valorReceber = totalValor + totalPremiosSaida + totalBonusForaHora;
    const descPct = obterDescontoPercentual();
    const valorLiquido = aplicarDesconto(valorReceber);

    // Card de total
    doc.setFillColor(236, 253, 245);
    doc.setDrawColor(16, 185, 129);
    doc.roundedRect(14, finalY + 4, 200, 30, 3, 3, 'FD');

    doc.setTextColor(21, 128, 61);
    doc.text(`VALOR A RECEBER DO CHEFE (BRUTO): € ${valorReceber.toFixed(2)}`, 18, finalY + 13);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(11);
    doc.setTextColor(22, 101, 52);
    doc.text(`Desconto do chefe (${descPct}%): - € ${(valorReceber - valorLiquido).toFixed(2)}`, 18, finalY + 20);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(6, 78, 59);
    doc.text(`VALOR A RECEBER LIMPO (LÍQUIDO): € ${valorLiquido.toFixed(2)}`, 18, finalY + 28);

    const otsIncertas = otsMes.filter(ot => ot.pagamentoIncerto === true);
    if (otsIncertas.length > 0) {
        const totalIncerto = otsIncertas.reduce((sum, ot) => sum + (parseFloat(ot.valorServico) || 0), 0);
        doc.setFontSize(11);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(183, 28, 28);
        doc.text(`⚠️ Ordens com pagamento incerto: ${otsIncertas.length} OT(s) - ${formatarEuroPDF(totalIncerto)} (fora do total acima)`, 14, finalY + 42);
    }

    doc.setTextColor(33, 33, 33);
    
    doc.save(`relatorio-ot-${mesAtual}${comDesconto ? '-liquido' : ''}.pdf`);
}

async function gerarExcel(comDesconto = false) {
    if (typeof ExcelJS === 'undefined' || typeof saveAs === 'undefined') {
        alert('Bibliotecas de Excel não carregadas. Recarregue a página e tente novamente.');
        return;
    }

    const mesAtual = document.getElementById('filtroMes').value ||
        `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;

    const categoriaFiltro = document.getElementById('filtroCategoria').value;
    const diaSemanaFiltro = document.getElementById('filtroDiaSemana')?.value || '';

    const diaSemanaTexto = {
        'sabado': 'Sábados',
        'domingo': 'Domingos',
        'bonus': 'Bônus',
        'festivo': 'Festivos',
        'fds': 'Fins de Semana',
        'especial': 'Dias Especiais (Sáb+Dom+Festivo+Bônus)',
        'foraHora': 'OT Fora de Hora'
    };

    const otsMes = obterOTsVisiveisNaTabela();

    const tableData = otsMes.map(ot => {
        const equipamentosRaw = (ot.equipamentos && ot.equipamentos.length > 0)
            ? ot.equipamentos.map(eq => (typeof eq === 'string') ? eq : (eq.mac || '')).filter(Boolean).join(', ')
            : (ot.macEquipamento || '');

        const valorAdicionalLista = (ot.adicionais && ot.adicionais.length > 0)
            ? ot.adicionais.reduce((sum, a) => sum + ((typeof a === 'object') ? (parseFloat(a.valor) || 0) : 0), 0)
            : 0;
        const valorServicoBaseRaw = parseFloat(ot.valorServicoBase);
        const valorAdicionalRaw = parseFloat(ot.valorAdicional);
        const valorFinalRaw = parseFloat(ot.valorServico);

        const valorServicoBase = Number.isFinite(valorServicoBaseRaw) ? valorServicoBaseRaw : 0;
        const valorAdicional = Number.isFinite(valorAdicionalRaw) && valorAdicionalRaw > 0
            ? valorAdicionalRaw
            : valorAdicionalLista;
        const valorFinal = Number.isFinite(valorFinalRaw) && valorFinalRaw > 0
            ? valorFinalRaw
            : Math.max(0, valorServicoBase + valorAdicional);

        const adicionaisTexto = (ot.adicionais && ot.adicionais.length > 0)
            ? ot.adicionais.map(a => {
                const nome = normalizarTextoPDF(typeof a === 'string' ? a : (a.nome || a.descricao || a.item || ''));
                return nome;
            }).filter(Boolean).join(', ')
            : normalizarTextoPDF(ot.adicional || '');

        const dataOT = new Date(ot.data);
        const diaSemana = dataOT.getDay();
        const isFestivo = ot.otFestivo === true;
        let diaIndicador = '';
        if (isFestivo) diaIndicador = ' (FEST)';
        else if (diaSemana === 0) diaIndicador = ' (DOM)';
        else if (diaSemana === 6) diaIndicador = ' (SAB)';

        return {
            data: dataOT.toLocaleDateString('pt-BR') + diaIndicador,
            ot: normalizarTextoPDF(ot.numeroOT || '-') + (ot.pagamentoIncerto === true ? ' ⚠️ INCERTA' : ''),
            pagamentoIncerto: ot.pagamentoIncerto === true,
            tipoTrabalho: normalizarTextoPDF(formatarTipoTrabalho(ot.tipoTrabalho).replace(/[🔧⚙️📦🔌]/g, '').trim()) || '-',
            tipoServico: normalizarTextoPDF(ot.tipologia || ot.tipoServico || '-'),
            adicionais: adicionaisTexto,
            valorAdicional: valorAdicional,
            equipamentos: normalizarTextoPDF(equipamentosRaw),
            observacoes: normalizarTextoPDF(ot.observacoes || ''),
            premioSaida: (parseFloat(ot.premioSabadoAplicado) || 0) + (parseFloat(ot.premioDomingoAplicado) || 0) + (parseFloat(ot.premioFestivoAplicado) || 0),
            bonusForaHora: parseFloat(ot.bonusForaHoraAplicado) || 0,
            horaForaHora: String(ot.horaForaHora || '').trim(),
            opcoesPremio: obterOpcoesPremioMarcadas(ot, { incluirForaHora: true }).join(', ') || '-',
            temBonus: ((parseFloat(ot.premioFestivoAplicado) || 0) > 0) || ((parseFloat(ot.bonusForaHoraAplicado) || 0) > 0) || ot.otPremioFestivo === true,
            valor: valorFinal
        };
    });

    const hasEquip = tableData.some(r => r.equipamentos);
    const hasObs = tableData.some(r => r.observacoes);
    const hasAdic = tableData.some(r => r.adicionais || (parseFloat(r.valorAdicional) || 0) > 0);

    const totalValor = tableData.filter(row => row.pagamentoIncerto !== true).reduce((sum, row) => sum + (parseFloat(row.valor) || 0), 0);

    const premiosSaidaPorDia = {};
    otsMes.filter(ot => ot.pagamentoIncerto !== true).forEach(ot => {
        const dataISO = getDataISO(ot.data);
        const premioSab = parseFloat(ot.premioSabadoAplicado) || 0;
        const premioDom = parseFloat(ot.premioDomingoAplicado) || 0;
        const premioFest = parseFloat(ot.premioFestivoAplicado) || 0;
        const totalDia = premioSab + premioDom + premioFest;

        const tipoPremio = (premioSab > 0)
            ? 'Sáb'
            : (premioDom > 0)
                ? 'Dom'
                : (premioFest > 0 && ot.otFestivo)
                    ? 'Festivo + Bônus'
                    : (premioFest > 0)
                        ? 'Bônus'
                        : '';
        const opcoesMarcadas = obterOpcoesPremioMarcadas(ot).join(', ') || '-';

        if (!(totalDia > 0)) return;

        const atual = premiosSaidaPorDia[dataISO];
        if (!atual || totalDia >= (atual.total || 0)) {
            premiosSaidaPorDia[dataISO] = {
                total: totalDia,
                tipo: tipoPremio,
                opcoes: opcoesMarcadas
            };
        }
    });

    const diasPremio = Object.keys(premiosSaidaPorDia).sort();
    const totalPremiosSaida = diasPremio.reduce((sum, d) => sum + (premiosSaidaPorDia[d]?.total || 0), 0);

    const totalBonusForaHora = otsMes.filter(ot => ot.pagamentoIncerto !== true).reduce((sum, ot) => sum + (parseFloat(ot.bonusForaHoraAplicado) || 0), 0);
    const otsForaHora = otsMes.filter(ot => ot.pagamentoIncerto !== true && ot.otForaHora && (parseFloat(ot.bonusForaHoraAplicado) || 0) > 0);

    const totalPontos = otsMes.filter(ot => ot.pagamentoIncerto !== true).reduce((sum, ot) => {
        const pServ = parseFloat(ot.pontosServico) || 0;
        const pAdd = parseFloat(ot.pontosAdicional) || 0;
        return sum + pServ + pAdd;
    }, 0);

    const valorReceber = totalValor + totalPremiosSaida + totalBonusForaHora;
    const descPct = obterDescontoPercentual();
    const valorLiquido = aplicarDesconto(valorReceber);
    const totalGeralRelatorio = comDesconto ? valorLiquido : valorReceber;
    const totalGeralLabel = comDesconto ? 'TOTAL GERAL (LÍQUIDO)' : 'TOTAL GERAL (BRUTO)';

    const filtros = [];
    if (categoriaFiltro) filtros.push(`Categoria: ${categoriaFiltro}`);
    if (diaSemanaFiltro) filtros.push(`Dias: ${diaSemanaTexto[diaSemanaFiltro] || diaSemanaFiltro}`);

    const resumo = [
        { Campo: 'Período', Valor: new Date(mesAtual + '-01').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }) },
        { Campo: 'Filtros', Valor: filtros.length > 0 ? filtros.join(' | ') : 'Sem filtros adicionais' },
        { Campo: 'Total de OTs', Valor: otsMes.length },
        { Campo: 'Total de Pontos', Valor: Number(totalPontos.toFixed(1)) },
        { Campo: 'Total Serviços (€)', Valor: Number(totalValor.toFixed(2)) },
        { Campo: 'Prêmios de Saída (€)', Valor: Number(totalPremiosSaida.toFixed(2)) },
        { Campo: 'Bônus Fora de Hora (€)', Valor: Number(totalBonusForaHora.toFixed(2)) },
        { Campo: 'Valor Bruto a Receber (€)', Valor: Number(valorReceber.toFixed(2)) }
    ];

    if (comDesconto) {
        resumo.push(
            { Campo: `Desconto (${descPct}%) (€)`, Valor: Number((valorReceber - valorLiquido).toFixed(2)) },
            { Campo: 'Valor Líquido a Receber (€)', Valor: Number(valorLiquido.toFixed(2)) }
        );
    }

    const otsIncertasExcel = otsMes.filter(ot => ot.pagamentoIncerto === true);
    if (otsIncertasExcel.length > 0) {
        resumo.push(
            { Campo: '⚠️ OTs pagamento incerto (qtd)', Valor: otsIncertasExcel.length },
            { Campo: '⚠️ Valor incerto fora do total (€)', Valor: Number(otsIncertasExcel.reduce((sum, ot) => sum + (parseFloat(ot.valorServico) || 0), 0).toFixed(2)) }
        );
    }

    const wb = new ExcelJS.Workbook();
    wb.creator = 'OT Telecom App';
    wb.created = new Date();

    const wsOT = wb.addWorksheet('OTs');

    const colunas = [
        { header: 'Dt', key: 'Dt', width: 16 },
        { header: 'OT', key: 'OT', width: 16 },
        { header: 'Trab.', key: 'Trab.', width: 18 },
        { header: 'Serviço', key: 'Serviço', width: 36 },
        ...(hasAdic ? [{ header: 'Adic.', key: 'Adic.', width: 18 }] : []),
        ...(hasEquip ? [{ header: 'Equipamentos', key: 'Equipamentos', width: 30 }] : []),
    { header: 'Premio', key: 'Premio', width: 14 },
        { header: 'Bônus?', key: 'Bônus?', width: 10 },
        { header: 'Prêmio (€)', key: 'Prêmio (€)', width: 14 },
        { header: 'F.Hora (€)', key: 'F.Hora (€)', width: 14 },
        { header: 'Hora FH', key: 'Hora FH', width: 10 },
        ...(hasAdic ? [{ header: 'Adic (€)', key: 'Adic (€)', width: 12 }] : []),
        { header: 'Total (€)', key: 'Total (€)', width: 14 },
        ...(hasObs ? [{ header: 'Obs.', key: 'Obs.', width: 30 }] : [])
    ];

    wsOT.columns = colunas;

    const headerRow = wsOT.getRow(1);
    headerRow.height = 20;
    headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    headerRow.alignment = { vertical: 'middle', horizontal: 'center' };
    headerRow.eachCell(cell => {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF3949AB' } };
        cell.border = {
            top: { style: 'thin', color: { argb: 'FF283593' } },
            bottom: { style: 'thin', color: { argb: 'FF283593' } },
            left: { style: 'thin', color: { argb: 'FF283593' } },
            right: { style: 'thin', color: { argb: 'FF283593' } }
        };
    });

    const valorColIndex = colunas.findIndex(c => c.key === 'Total (€)') + 1;
    const trabColIndex = colunas.findIndex(c => c.key === 'Trab.') + 1;
    const tipoServicoColIndex = colunas.findIndex(c => c.key === 'Serviço') + 1;
    const adicTextoColIndex = colunas.findIndex(c => c.key === 'Adic.') + 1;
    const adicValorColIndex = colunas.findIndex(c => c.key === 'Adic (€)') + 1;

    const linhasOTExcel = tableData.map((r) => {
        const row = {
            Dt: r.data,
            OT: r.ot,
            'Trab.': r.tipoTrabalho,
            'Serviço': r.tipoServico,
            ...(hasAdic ? { 'Adic.': r.adicionais } : {}),
            ...(hasEquip ? { Equipamentos: r.equipamentos } : {}),
            'Premio': r.opcoesPremio,
            'Bônus?': r.temBonus ? 'SIM' : 'NÃO',
            'Prêmio (€)': Number(r.premioSaida.toFixed(2)),
            'F.Hora (€)': Number(r.bonusForaHora.toFixed(2)),
            'Hora FH': r.horaForaHora || '-',
            ...(hasAdic ? { 'Adic (€)': Number(r.valorAdicional.toFixed(2)) } : {}),
            'Total (€)': r.valor,
            ...(hasObs ? { 'Obs.': r.observacoes } : {})
        };
        return row;
    });

    linhasOTExcel.forEach((rowData, index) => {
        const row = wsOT.addRow(rowData);
        const corFundo = index % 2 === 0 ? 'FFF8FAFF' : 'FFFFFFFF';
        const servicoNorm = normalizarTextoComparacao(rowData['Serviço'] || '');
        const isReutilizada = servicoNorm.includes('reutiliz');
        const isNovaInstalacao = servicoNorm.includes('nova') || servicoNorm.includes('instal');

        row.eachCell(cell => {
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: corFundo } };
            cell.font = { color: { argb: 'FF1F2937' } };
            cell.border = {
                top: { style: 'thin', color: { argb: 'FFE0E0E0' } },
                bottom: { style: 'thin', color: { argb: 'FFE0E0E0' } },
                left: { style: 'thin', color: { argb: 'FFE0E0E0' } },
                right: { style: 'thin', color: { argb: 'FFE0E0E0' } }
            };
            cell.alignment = { vertical: 'middle' };
        });

        const valorCell = row.getCell(valorColIndex);
        valorCell.numFmt = '€ #,##0.00';
        valorCell.alignment = { horizontal: 'right', vertical: 'middle' };

        if (hasAdic && adicValorColIndex > 0) {
            const adicValCell = row.getCell(adicValorColIndex);
            adicValCell.numFmt = '€ #,##0.00';
            adicValCell.alignment = { horizontal: 'right', vertical: 'middle' };
        }

        if (tipoServicoColIndex > 0) {
            const svcCell = row.getCell(tipoServicoColIndex);
            const trabCell = trabColIndex > 0 ? row.getCell(trabColIndex) : null;
            if (isReutilizada) {
                svcCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD6EAF8' } };
                svcCell.font = { bold: true, color: { argb: 'FF154360' } };
                if (trabCell) {
                    trabCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD6EAF8' } };
                    trabCell.font = { bold: true, color: { argb: 'FF154360' } };
                }
            } else if (isNovaInstalacao) {
                svcCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD5F5E3' } };
                svcCell.font = { bold: true, color: { argb: 'FF145A32' } };
                if (trabCell) {
                    trabCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD5F5E3' } };
                    trabCell.font = { bold: true, color: { argb: 'FF145A32' } };
                }
            }
        }

        if (hasAdic && adicTextoColIndex > 0 && rowData['Adic.']) {
            const adicTxtCell = row.getCell(adicTextoColIndex);
            adicTxtCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF3CD' } };
            adicTxtCell.font = { color: { argb: 'FF7D6608' } };
        }
        if (hasAdic && adicValorColIndex > 0 && (parseFloat(rowData['Adic (€)']) || 0) > 0) {
            const adicValCell = row.getCell(adicValorColIndex);
            adicValCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF3CD' } };
            adicValCell.font = { bold: true, color: { argb: 'FF7D6608' } };
        }

        const bonusCell = row.getCell(colunas.findIndex(c => c.key === 'Bônus?') + 1);
        bonusCell.font = {
            bold: true,
            color: { argb: rowData['Bônus?'] === 'SIM' ? 'FFC62828' : 'FF1F2937' }
        };
        bonusCell.alignment = { horizontal: 'center', vertical: 'middle' };

        const premioSaidaCell = row.getCell(colunas.findIndex(c => c.key === 'Prêmio (€)') + 1);
        premioSaidaCell.numFmt = '€ #,##0.00';
        premioSaidaCell.alignment = { horizontal: 'right', vertical: 'middle' };

        const bonusForaHoraCell = row.getCell(colunas.findIndex(c => c.key === 'F.Hora (€)') + 1);
        bonusForaHoraCell.numFmt = '€ #,##0.00';
        bonusForaHoraCell.alignment = { horizontal: 'right', vertical: 'middle' };

        row.height = 18;
    });

    const totalRow = wsOT.addRow({
        Dt: totalGeralLabel,
        'Total (€)': Number(totalGeralRelatorio.toFixed(2))
    });
    totalRow.height = 22;
    totalRow.eachCell(cell => {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1B5E20' } };
        cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        cell.border = {
            top: { style: 'thin', color: { argb: 'FF0D3A12' } },
            bottom: { style: 'thin', color: { argb: 'FF0D3A12' } },
            left: { style: 'thin', color: { argb: 'FF0D3A12' } },
            right: { style: 'thin', color: { argb: 'FF0D3A12' } }
        };
    });
    totalRow.getCell(valorColIndex).numFmt = '€ #,##0.00';
    totalRow.getCell(valorColIndex).alignment = { horizontal: 'right', vertical: 'middle' };

    wsOT.views = [{ state: 'frozen', ySplit: 1 }];
    wsOT.autoFilter = {
        from: { row: 1, column: 1 },
        to: { row: 1, column: colunas.length }
    };

    const wsResumo = wb.addWorksheet('Resumo');
    wsResumo.columns = [
        { header: 'Campo', key: 'Campo', width: 34 },
        { header: 'Valor', key: 'Valor', width: 30 }
    ];
    const resumoHeader = wsResumo.getRow(1);
    resumoHeader.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    resumoHeader.eachCell(cell => {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF00695C' } };
    });

    resumo.forEach(item => {
        const row = wsResumo.addRow(item);
        row.eachCell((cell, col) => {
            cell.border = {
                top: { style: 'thin', color: { argb: 'FFE0F2F1' } },
                bottom: { style: 'thin', color: { argb: 'FFE0F2F1' } },
                left: { style: 'thin', color: { argb: 'FFE0F2F1' } },
                right: { style: 'thin', color: { argb: 'FFE0F2F1' } }
            };
            if (col === 2 && typeof item.Valor === 'number') {
                cell.numFmt = '#,##0.00';
            }
        });
    });

    if (diasPremio.length > 0) {
        const wsPremio = wb.addWorksheet('Premios Saida');
        wsPremio.columns = [
            { header: 'Data', key: 'Data', width: 14 },
            { header: 'Tipo', key: 'Tipo', width: 18 },
            { header: 'Opções Marcadas', key: 'Opções Marcadas', width: 40 },
            { header: 'Prêmio (€)', key: 'Prêmio (€)', width: 14 }
        ];
        wsPremio.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
        wsPremio.getRow(1).eachCell(c => {
            c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF5E35B1' } };
        });

        diasPremio.forEach(d => {
            const p = premiosSaidaPorDia[d];
            const row = wsPremio.addRow({
                Data: formatarDataBRFromISODate(d),
                Tipo: p?.tipo || '-',
                'Opções Marcadas': p?.opcoes || '-',
                'Prêmio (€)': Number((p?.total || 0).toFixed(2))
            });
            row.getCell(4).numFmt = '€ #,##0.00';
        });
    }

    if (otsForaHora.length > 0) {
        const wsForaHora = wb.addWorksheet('Bonus Fora Hora');
        wsForaHora.columns = [
            { header: 'Data', key: 'Data', width: 14 },
            { header: 'OT', key: 'OT', width: 18 },
            { header: 'Hora', key: 'Hora', width: 12 },
            { header: 'Bônus Fora Hora (€)', key: 'Bônus Fora Hora (€)', width: 22 }
        ];
        wsForaHora.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
        wsForaHora.getRow(1).eachCell(c => {
            c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1565C0' } };
        });

        otsForaHora.forEach(ot => {
            const row = wsForaHora.addRow({
                Data: formatarDataBRFromISODate(getDataISO(ot.data)),
                OT: normalizarTextoPDF(ot.numeroOT || '-'),
                Hora: String(ot.horaForaHora || '').trim() || '-',
                'Bônus Fora Hora (€)': Number((parseFloat(ot.bonusForaHoraAplicado) || 0).toFixed(2))
            });
            row.getCell(4).numFmt = '€ #,##0.00';
        });
    }

    const buffer = await wb.xlsx.writeBuffer();
    const blob = new Blob([
        buffer
    ], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });

    saveAs(blob, `relatorio-ot-${mesAtual}${comDesconto ? '-liquido' : ''}.xlsx`);
}

let resultadoComparacaoExcel = null;

function arquivoComparacaoExcelEhValido(arquivo) {
    if (!arquivo?.name) return false;
    return /\.(xlsx|xls|csv)$/i.test(arquivo.name);
}

function obterPrimeiroArquivoExcelValido(arquivos) {
    if (!arquivos?.length) return null;
    const lista = Array.from(arquivos).filter(arquivoComparacaoExcelEhValido);
    if (!lista.length) return null;

    const prioridade = { '.xlsx': 0, '.xls': 1, '.csv': 2 };
    lista.sort((a, b) => {
        const extA = (a.name.match(/\.[^.]+$/)?.[0] || '').toLowerCase();
        const extB = (b.name.match(/\.[^.]+$/)?.[0] || '').toLowerCase();
        return (prioridade[extA] ?? 99) - (prioridade[extB] ?? 99);
    });

    return lista[0];
}

async function abrirImportacaoComparacaoExcel() {
    if (window.showOpenFilePicker) {
        try {
            const [handle] = await window.showOpenFilePicker({
                multiple: false,
                excludeAcceptAllOption: false,
                types: [
                    {
                        description: 'Planilhas',
                        accept: {
                            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
                            'application/vnd.ms-excel': ['.xls'],
                            'text/csv': ['.csv']
                        }
                    }
                ]
            });

            const arquivo = await handle.getFile();
            if (arquivo) {
                await processarArquivoComparacaoExcelArquivo(arquivo);
                return;
            }
        } catch (err) {
            if (err?.name === 'AbortError') return;
            console.warn('Falha no seletor nativo de arquivo, usando fallback:', err);
        }
    }

    abrirArquivoComparacaoExcelDesktop();
}

function abrirArquivoComparacaoExcelDesktop() {
    const inputDesktop = document.getElementById('inputCompararExcelDesktop');
    if (inputDesktop) {
        inputDesktop.value = '';
        inputDesktop.click();
        return;
    }

    const input = document.getElementById('inputCompararExcel');
    if (input) {
        input.value = '';
        input.click();
        return;
    }

    alert('Campo de importação Excel não encontrado.');
}

function abrirPastaComparacaoExcelDesktop() {
    const inputPasta = document.getElementById('inputCompararExcelPasta');
    if (!inputPasta) {
        alert('Campo de seleção de pasta não encontrado.');
        return;
    }

    inputPasta.value = '';
    inputPasta.click();
}

function normalizarTextoComparacao(valor) {
    return String(valor || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '')
        .trim();
}

function parseValorComparacao(valor) {
    if (typeof valor === 'number') return valor;
    if (valor === undefined || valor === null) return 0;

    let texto = String(valor).trim();
    if (!texto) return 0;

    texto = texto.replace(/[^0-9,.-]/g, '');
    const temVirgula = texto.includes(',');
    const temPonto = texto.includes('.');

    if (temVirgula && temPonto) {
        const idxVirgula = texto.lastIndexOf(',');
        const idxPonto = texto.lastIndexOf('.');
        if (idxPonto > idxVirgula) {
            texto = texto.replace(/,/g, '');
        } else {
            texto = texto.replace(/\./g, '').replace(',', '.');
        }
    } else if (temVirgula) {
        texto = texto.replace(',', '.');
    }

    return parseFloat(texto) || 0;
}

function calcularResumoValoresComparacao(importados, appRows, campoApp) {
    const mapImport = new Map();
    const mapApp = new Map();

    importados.forEach(item => {
        const refNorm = normalizarTextoComparacao(item.principal);
        if (!refNorm) return;
        const refOriginal = String(item.principal || '-').trim() || '-';
        const valor = parseValorComparacao(item.valor);
        const atual = mapImport.get(refNorm) || { referencia: refOriginal, totalExcel: 0 };
        atual.totalExcel += valor;
        if (!atual.referencia || atual.referencia === '-') atual.referencia = refOriginal;
        mapImport.set(refNorm, atual);
    });

    appRows.forEach(item => {
        const refNorm = normalizarTextoComparacao(item[campoApp]);
        if (!refNorm) return;
        const refOriginal = String(item[campoApp] || '-').trim() || '-';
        const valor = parseValorComparacao(item.valor);
        const atual = mapApp.get(refNorm) || { referencia: refOriginal, totalApp: 0 };
        atual.totalApp += valor;
        if (!atual.referencia || atual.referencia === '-') atual.referencia = refOriginal;
        mapApp.set(refNorm, atual);
    });

    const chaves = new Set([...mapImport.keys(), ...mapApp.keys()]);
    const diferencasValor = [];
    chaves.forEach(chave => {
        const i = mapImport.get(chave) || { referencia: '-', totalExcel: 0 };
        const a = mapApp.get(chave) || { referencia: i.referencia || '-', totalApp: 0 };
        const diferenca = (a.totalApp || 0) - (i.totalExcel || 0);
        diferencasValor.push({
            referencia: a.referencia || i.referencia || '-',
            totalExcel: Number((i.totalExcel || 0).toFixed(2)),
            totalApp: Number((a.totalApp || 0).toFixed(2)),
            diferenca: Number(diferenca.toFixed(2))
        });
    });

    diferencasValor.sort((x, y) => String(x.referencia).localeCompare(String(y.referencia), 'pt-BR'));

    const totalExcel = diferencasValor.reduce((s, l) => s + (parseFloat(l.totalExcel) || 0), 0);
    const totalApp = diferencasValor.reduce((s, l) => s + (parseFloat(l.totalApp) || 0), 0);
    const diferencaTotal = totalApp - totalExcel;
    const totalPenalizacaoExcel = importados
        .map(i => parseValorComparacao(i.valor))
        .filter(v => v < 0)
        .reduce((s, v) => s + v, 0);

    return {
        diferencasValor,
        totalExcel: Number(totalExcel.toFixed(2)),
        totalApp: Number(totalApp.toFixed(2)),
        diferencaTotal: Number(diferencaTotal.toFixed(2)),
        totalPenalizacaoExcel: Number(totalPenalizacaoExcel.toFixed(2))
    };
}

function encontrarColunaPorSinonimos(colunas, sinonimos) {
    let melhor = null;
    let melhorScore = -1;

    colunas.forEach(col => {
        const normalizada = normalizarTextoComparacao(col);
        let score = -1;
        sinonimos.forEach(s => {
            const sn = normalizarTextoComparacao(s);
            if (!sn) return;
            if (normalizada === sn) score = Math.max(score, 3);
            else if (normalizada.startsWith(sn) || normalizada.endsWith(sn)) score = Math.max(score, 2);
            else if (normalizada.includes(sn)) score = Math.max(score, 1);
        });

        if (score > melhorScore) {
            melhorScore = score;
            melhor = col;
        }
    });

    return melhorScore >= 0 ? melhor : null;
}

function montarContagemComparacao(lista, campo, usarValor) {
    const counts = new Map();
    const exemplos = new Map();

    lista.forEach(item => {
        const principal = normalizarTextoComparacao(item[campo]);
        if (!principal) return;
        const valorNum = parseValorComparacao(item.valor);
        const valorParte = usarValor ? `|${valorNum.toFixed(2)}` : '|';
        const chave = `${principal}${valorParte}`;

        counts.set(chave, (counts.get(chave) || 0) + 1);
        if (!exemplos.has(chave)) {
            exemplos.set(chave, {
                principalOriginal: String(item[campo] || '').trim(),
                valor: valorNum
            });
        }
    });

    return { counts, exemplos };
}

function compararListasComContagem(importados, appRows, campoApp, usarValor = true) {
    const imp = montarContagemComparacao(importados, 'principal', usarValor);
    const app = montarContagemComparacao(appRows, campoApp, usarValor);

    let coincidencias = 0;
    imp.counts.forEach((qtdImp, chave) => {
        const qtdApp = app.counts.get(chave) || 0;
        coincidencias += Math.min(qtdImp, qtdApp);
    });

    const faltandoNoApp = [];
    imp.counts.forEach((qtdImp, chave) => {
        const qtdApp = app.counts.get(chave) || 0;
        const diff = qtdImp - qtdApp;
        if (diff > 0) {
            const ex = imp.exemplos.get(chave) || { principalOriginal: chave, valor: 0 };
            faltandoNoApp.push({
                referencia: ex.principalOriginal,
                valor: ex.valor,
                quantidade: diff
            });
        }
    });

    const extrasNoApp = [];
    app.counts.forEach((qtdApp, chave) => {
        const qtdImp = imp.counts.get(chave) || 0;
        const diff = qtdApp - qtdImp;
        if (diff > 0) {
            const ex = app.exemplos.get(chave) || { principalOriginal: chave, valor: 0 };
            extrasNoApp.push({
                referencia: ex.principalOriginal,
                valor: ex.valor,
                quantidade: diff
            });
        }
    });

    return { coincidencias, faltandoNoApp, extrasNoApp };
}

function renderizarPainelComparacaoExcel(resultado) {
    const painel = document.getElementById('painelComparacaoExcel');
    const resumoEl = document.getElementById('resumoComparacaoExcel');
    const detalhesEl = document.getElementById('detalhesComparacaoExcel');
    if (!painel || !resumoEl || !detalhesEl) return;

    const fmt = (n) => `€ ${Number(n || 0).toFixed(2).replace('.', ',')}`;

    resumoEl.innerHTML = `
        <div><strong>Coluna principal detectada:</strong> ${resultado.colunaPrincipal}</div>
        <div><strong>Coluna de valor detectada:</strong> ${resultado.colunaValor || 'não encontrada (comparação por referência)'}</div>
        <div><strong>Modo de comparação usado:</strong> ${resultado.modoComparacao}</div>
        <div><strong>Linhas no Excel:</strong> ${resultado.totalExcel} | <strong>Registros no app:</strong> ${resultado.totalApp}</div>
        <div><strong>Faltando no app:</strong> ${resultado.faltandoNoApp.length} | <strong>Extras no app:</strong> ${resultado.extrasNoApp.length}</div>
        <div><strong>Total Excel (chefe):</strong> ${fmt(resultado.totalValorExcel)} | <strong>Total App:</strong> ${fmt(resultado.totalValorApp)} | <strong>Diferença (App - Excel):</strong> ${fmt(resultado.diferencaTotalValor)}</div>
        <div><strong>Penalizações detectadas no Excel (valores negativos):</strong> ${fmt(resultado.totalPenalizacaoExcel)}</div>
    `;

    const montarTabela = (titulo, linhas, cor) => {
        if (!linhas || linhas.length === 0) {
            return `<div style="margin-top:8px;"><strong>${titulo}:</strong> Nenhum item.</div>`;
        }
        const rows = linhas.map(l => `
            <tr>
                <td style="padding:6px; border-bottom:1px solid #eee;">${normalizarTextoPDF(l.referencia || '-')}</td>
                <td style="padding:6px; border-bottom:1px solid #eee; text-align:right;">${fmt(l.valor)}</td>
                <td style="padding:6px; border-bottom:1px solid #eee; text-align:center;">${l.quantidade}</td>
            </tr>
        `).join('');

        return `
            <div style="margin-top:12px; border:1px solid ${cor}; border-radius:8px; overflow:hidden;">
                <div style="background:${cor}; color:#fff; padding:8px 10px; font-weight:600;">${titulo}</div>
                <table style="width:100%; border-collapse:collapse; background:#fff;">
                    <thead>
                        <tr>
                            <th style="text-align:left; padding:6px; border-bottom:1px solid #eee;">Referência</th>
                            <th style="text-align:right; padding:6px; border-bottom:1px solid #eee;">Valor</th>
                            <th style="text-align:center; padding:6px; border-bottom:1px solid #eee;">Qtd.</th>
                        </tr>
                    </thead>
                    <tbody>${rows}</tbody>
                </table>
            </div>
        `;
    };

    const diferencasValorRows = (resultado.diferencasValor || []).map(l => `
        <tr>
            <td style="padding:6px; border-bottom:1px solid #eee;">${normalizarTextoPDF(l.referencia || '-')}</td>
            <td style="padding:6px; border-bottom:1px solid #eee; text-align:right;">${fmt(l.totalExcel)}</td>
            <td style="padding:6px; border-bottom:1px solid #eee; text-align:right;">${fmt(l.totalApp)}</td>
            <td style="padding:6px; border-bottom:1px solid #eee; text-align:right; font-weight:700; color:${l.diferenca < 0 ? '#c0392b' : '#1e8449'};">${fmt(l.diferenca)}</td>
        </tr>
    `).join('');

    const blocoDiferencas = `
        <div style="margin-top:12px; border:1px solid #16a085; border-radius:8px; overflow:hidden;">
            <div style="background:#16a085; color:#fff; padding:8px 10px; font-weight:600;">Diferença de valores (App x Excel do chefe)</div>
            <table style="width:100%; border-collapse:collapse; background:#fff;">
                <thead>
                    <tr>
                        <th style="text-align:left; padding:6px; border-bottom:1px solid #eee;">Referência</th>
                        <th style="text-align:right; padding:6px; border-bottom:1px solid #eee;">Excel</th>
                        <th style="text-align:right; padding:6px; border-bottom:1px solid #eee;">App</th>
                        <th style="text-align:right; padding:6px; border-bottom:1px solid #eee;">Dif.</th>
                    </tr>
                </thead>
                <tbody>${diferencasValorRows || '<tr><td colspan="4" style="padding:8px;">Sem diferenças de valor.</td></tr>'}</tbody>
            </table>
        </div>
    `;

    detalhesEl.innerHTML =
        montarTabela('Itens faltando no app (presentes no Excel)', resultado.faltandoNoApp, '#c0392b') +
        montarTabela('Itens extras no app (não encontrados no Excel)', resultado.extrasNoApp, '#2e86de') +
        blocoDiferencas;

    painel.style.display = 'block';
    const vazio = document.getElementById('comparacaoExcelVazia');
    if (vazio) vazio.style.display = 'none';
    if (typeof mostrarAba === 'function') mostrarAba('comparacao');
}

function fecharPainelComparacaoExcel() {
    const painel = document.getElementById('painelComparacaoExcel');
    if (painel) painel.style.display = 'none';
    const vazio = document.getElementById('comparacaoExcelVazia');
    if (vazio) vazio.style.display = 'block';
}

function visualizarResultadoComparacaoExcel() {
    if (!resultadoComparacaoExcel) {
        alert('Nenhuma comparação foi executada ainda.');
        return;
    }

    if (typeof mostrarAba === 'function') mostrarAba('comparacao');
    const painel = document.getElementById('painelComparacaoExcel');
    if (painel) {
        painel.style.display = 'block';
        painel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
}

function exportarComparacaoExcel() {
    if (!resultadoComparacaoExcel) {
        alert('Nenhuma comparação foi executada ainda.');
        return;
    }
    if (typeof XLSX === 'undefined') {
        alert('Biblioteca de Excel não carregada.');
        return;
    }

    const wb = XLSX.utils.book_new();
    const resumo = [
        { Campo: 'Coluna principal detectada', Valor: resultadoComparacaoExcel.colunaPrincipal },
        { Campo: 'Coluna valor detectada', Valor: resultadoComparacaoExcel.colunaValor || 'não encontrada' },
        { Campo: 'Modo comparação', Valor: resultadoComparacaoExcel.modoComparacao },
        { Campo: 'Linhas no Excel', Valor: resultadoComparacaoExcel.totalExcel },
        { Campo: 'Registros no app', Valor: resultadoComparacaoExcel.totalApp },
        { Campo: 'Faltando no app', Valor: resultadoComparacaoExcel.faltandoNoApp.length },
        { Campo: 'Extras no app', Valor: resultadoComparacaoExcel.extrasNoApp.length },
        { Campo: 'Total Excel (chefe)', Valor: Number((resultadoComparacaoExcel.totalValorExcel || 0).toFixed(2)) },
        { Campo: 'Total App', Valor: Number((resultadoComparacaoExcel.totalValorApp || 0).toFixed(2)) },
        { Campo: 'Diferença (App - Excel)', Valor: Number((resultadoComparacaoExcel.diferencaTotalValor || 0).toFixed(2)) },
        { Campo: 'Penalizações no Excel (negativos)', Valor: Number((resultadoComparacaoExcel.totalPenalizacaoExcel || 0).toFixed(2)) }
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(resumo), 'Resumo');

    const faltando = resultadoComparacaoExcel.faltandoNoApp.map(i => ({
        Referencia: i.referencia,
        Valor: Number((i.valor || 0).toFixed(2)),
        Quantidade: i.quantidade
    }));
    const extras = resultadoComparacaoExcel.extrasNoApp.map(i => ({
        Referencia: i.referencia,
        Valor: Number((i.valor || 0).toFixed(2)),
        Quantidade: i.quantidade
    }));

    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(faltando.length ? faltando : [{ Referencia: 'Nenhum item faltando', Valor: 0, Quantidade: 0 }]), 'Faltando no App');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(extras.length ? extras : [{ Referencia: 'Nenhum item extra', Valor: 0, Quantidade: 0 }]), 'Extras no App');

    const diferencasValor = (resultadoComparacaoExcel.diferencasValor || []).map(l => ({
        Referencia: l.referencia,
        Excel: Number((l.totalExcel || 0).toFixed(2)),
        App: Number((l.totalApp || 0).toFixed(2)),
        Diferenca: Number((l.diferenca || 0).toFixed(2))
    }));
    XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(diferencasValor.length ? diferencasValor : [{ Referencia: 'Sem diferenças', Excel: 0, App: 0, Diferenca: 0 }]),
        'Diferença de Valores'
    );

    const dataTag = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(wb, `comparacao-relatorio-${dataTag}.xlsx`);
}

async function processarArquivoComparacaoExcel(evt) {
    const arquivo = evt?.target?.files?.[0];
    if (!arquivo) return;

    await processarArquivoComparacaoExcelArquivo(arquivo);
}

async function processarArquivoComparacaoExcelArquivo(arquivo) {
    if (!arquivoComparacaoExcelEhValido(arquivo)) {
        alert('Selecione um arquivo válido (.xlsx, .xls ou .csv).');
        return;
    }

    if (typeof XLSX === 'undefined') {
        alert('Biblioteca de Excel não carregada.');
        return;
    }

    const buffer = await arquivo.arrayBuffer();
    const wb = XLSX.read(buffer, { type: 'array' });
    const sheetName = wb.SheetNames?.[0];
    if (!sheetName) {
        alert('Arquivo Excel sem abas válidas.');
        return;
    }

    const ws = wb.Sheets[sheetName];
    const linhas = XLSX.utils.sheet_to_json(ws, { defval: '' });
    if (!linhas.length) {
        alert('A planilha está vazia.');
        return;
    }

    const colunas = Object.keys(linhas[0] || {});
    const colunaPrincipal = encontrarColunaPorSinonimos(colunas, [
        'ot', 'ordem', 'orden', 'servico', 'serviço', 'ordem de trabalho', 'numero ot', 'número ot'
    ]);
    const colunaValor = encontrarColunaPorSinonimos(colunas, [
        'valor', 'precio', 'preco', 'preço', 'cifrao', 'cifrão', 'total', '€', '$'
    ]);

    if (!colunaPrincipal) {
        alert('Não encontrei coluna principal (OT/Ordem/Orden/Serviço) no Excel enviado.');
        return;
    }

    const importados = linhas
        .map(l => ({
            principal: l[colunaPrincipal],
            valor: colunaValor ? l[colunaValor] : 0
        }))
        .filter(i => String(i.principal || '').trim().length > 0);

    const otsVisiveis = obterOTsVisiveisNaTabela();
    const appRows = otsVisiveis.map(ot => ({
        ot: ot.numeroOT || '-',
        servico: ot.tipologia || ot.tipoServico || '-',
        valor: parseFloat(ot.valorServico) || 0
    }));

    const comparaOT = compararListasComContagem(importados, appRows, 'ot', !!colunaValor);
    const comparaServico = compararListasComContagem(importados, appRows, 'servico', !!colunaValor);
    const usarServico = comparaServico.coincidencias > comparaOT.coincidencias;
    const base = usarServico ? comparaServico : comparaOT;
    const resumoValores = calcularResumoValoresComparacao(importados, appRows, usarServico ? 'servico' : 'ot');

    resultadoComparacaoExcel = {
        colunaPrincipal,
        colunaValor,
        modoComparacao: usarServico ? 'Serviço + Valor' : 'OT + Valor',
        totalExcel: importados.length,
        totalApp: appRows.length,
        totalValorExcel: resumoValores.totalExcel,
        totalValorApp: resumoValores.totalApp,
        diferencaTotalValor: resumoValores.diferencaTotal,
        totalPenalizacaoExcel: resumoValores.totalPenalizacaoExcel,
        diferencasValor: resumoValores.diferencasValor,
        faltandoNoApp: base.faltandoNoApp.sort((a, b) => String(a.referencia).localeCompare(String(b.referencia), 'pt-BR')),
        extrasNoApp: base.extrasNoApp.sort((a, b) => String(a.referencia).localeCompare(String(b.referencia), 'pt-BR'))
    };

    renderizarPainelComparacaoExcel(resultadoComparacaoExcel);
}

document.getElementById('inputCompararExcel')?.addEventListener('change', function(evt) {
    processarArquivoComparacaoExcel(evt).catch(err => {
        console.error('Erro ao comparar Excel:', err);
        alert('Erro ao ler/comparar o Excel. Verifique o arquivo e tente novamente.');
    });
});

document.getElementById('inputCompararExcelDesktop')?.addEventListener('change', function(evt) {
    processarArquivoComparacaoExcel(evt).catch(err => {
        console.error('Erro ao comparar Excel (desktop):', err);
        alert('Erro ao ler/comparar o arquivo do PC. Verifique o arquivo e tente novamente.');
    });
});

document.getElementById('inputCompararExcelPasta')?.addEventListener('change', function(evt) {
    const arquivo = obterPrimeiroArquivoExcelValido(evt?.target?.files);
    if (!arquivo) {
        alert('Nenhum arquivo Excel/CSV válido foi encontrado na pasta selecionada.');
        return;
    }

    processarArquivoComparacaoExcelArquivo(arquivo).catch(err => {
        console.error('Erro ao comparar Excel (pasta):', err);
        alert('Erro ao ler/comparar o arquivo encontrado na pasta. Verifique e tente novamente.');
    });
});

// Gerar PDF com Equipamentos
function gerarPDFComEquipamentos() {
    alert('PDF com equipamentos foi removido. Use o botão "📄 Gerar PDF".');
    return;
    
    // Aplicar filtros adicionais
    if (categoriaFiltro) {
        otsMes = otsMes.filter(ot => ot.categoria === categoriaFiltro);
    }
    if (redeFiltro) {
        otsMes = otsMes.filter(ot => ot.rede === redeFiltro);
    }
    
    // Cabeçalho
    doc.setFontSize(18);
    doc.text('Relatório de OTs com Equipamentos', 14, 20);
    doc.setFontSize(11);
    doc.text(`Período: ${new Date(mesAtual + '-01').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })}`, 14, 28);
    
    if (categoriaFiltro || redeFiltro) {
        let filtros = 'Filtros: ';
        if (categoriaFiltro) filtros += `Categoria: ${categoriaFiltro} `;
        if (redeFiltro) filtros += `Rede: ${redeFiltro}`;
        doc.text(filtros, 14, 34);
    }
    
    // Tabela com equipamentos
    const tableData = otsMes.map(ot => {
        const equipamentos = ot.equipamentos && ot.equipamentos.length > 0
            ? ot.equipamentos.map(eq => typeof eq === 'string' ? eq : `${eq.tipo}: ${eq.mac}`).join(', ')
            : (ot.macEquipamento || '-');
        
        return [
            new Date(ot.data).toLocaleDateString('pt-BR'),
            ot.numeroOT,
            ot.tipoServico,
            ot.rede || '-',
            equipamentos,
            ot.observacoes || '-',
            `€ ${ot.valorServico.toFixed(2)}`
        ];
    });
    
    doc.autoTable({
        startY: categoriaFiltro || redeFiltro ? 40 : 35,
        head: [['Data', 'OT', 'Serviço', 'Rede', 'Equipamentos', 'Observações', 'Valor']],
        body: tableData,
        theme: 'striped',
        headStyles: { fillColor: [39, 174, 96] },
        styles: { fontSize: 8 },
        columnStyles: {
            0: { cellWidth: 22 },
            1: { cellWidth: 20 },
            2: { cellWidth: 45 },
            3: { cellWidth: 20 },
            4: { cellWidth: 55 },
            5: { cellWidth: 50 },
            6: { cellWidth: 25, fontStyle: 'bold' }
        }
    });
    
    // Resumo
    const totalValor = otsMes.reduce((sum, ot) => sum + ot.valorServico, 0);
    
    // PRÉMIOS DE SAÍDA: Sábado, Domingo e Festivo (1x por dia)
    const premiosSaidaPorDia = {};
    otsMes.forEach(ot => {
        const dataISO = getDataISO(ot.data);

        const premioSab = parseFloat(ot.premioSabadoAplicado) || 0;
        const premioDom = parseFloat(ot.premioDomingoAplicado) || 0;
        const premioFest = parseFloat(ot.premioFestivoAplicado) || 0;
        const totalDia = premioSab + premioDom + premioFest;

        const tipoPremio = (premioSab > 0 || ot.otSabado)
            ? 'Sáb'
            : (premioDom > 0 || ot.otDomingo)
                ? 'Dom'
                : ((premioFest > 0 || ot.otPremioFestivo) && ot.otFestivo)
                    ? 'Festivo + Bônus'
                    : (premioFest > 0 || ot.otPremioFestivo)
                        ? 'Bônus'
                        : (ot.otFestivo ? 'Festivo' : '');

        if (!(totalDia > 0 || ot.otSabado || ot.otDomingo || ot.otFestivo)) return;

        const atual = premiosSaidaPorDia[dataISO];
        if (!atual || totalDia >= (atual.total || 0)) {
            premiosSaidaPorDia[dataISO] = {
                sabado: premioSab,
                domingo: premioDom,
                festivo: premioFest,
                total: totalDia,
                tipo: tipoPremio
            };
        }
    });
    
    const diasPremio = Object.keys(premiosSaidaPorDia).sort();
    const totalPremiosSaida = diasPremio.reduce((sum, d) => sum + (premiosSaidaPorDia[d]?.total || 0), 0);
    const totalBonusForaHora = otsMes.reduce((sum, ot) => sum + (parseFloat(ot.bonusForaHoraAplicado) || 0), 0);
    const totalPontos = otsMes.reduce((sum, ot) => {
        const pServ = parseFloat(ot.pontosServico) || 0;
        const pAdd = parseFloat(ot.pontosAdicional) || 0;
        return sum + pServ + pAdd;
    }, 0);
    
    let finalY = doc.lastAutoTable.finalY + 10;
    doc.setFontSize(11);
    doc.text(`Total de OTs: ${otsMes.length}`, 14, finalY);
    doc.text(`Total de Pontos: ${totalPontos.toFixed(1)}`, 14, finalY + 7);
    
    if (totalPremiosSaida > 0 || diasPremio.length > 0) {
        doc.setFontSize(11);
        doc.setFont(undefined, 'normal');
        doc.text(`Prémios de Saída (1x por dia): € ${totalPremiosSaida.toFixed(2)}`, 14, finalY + 14);

        const tablePremios = diasPremio.map(d => {
            const p = premiosSaidaPorDia[d];
            return [
                formatarDataBRFromISODate(d),
                p?.tipo || '-',
                `€ ${(p?.total || 0).toFixed(2)}`
            ];
        });

        doc.autoTable({
            startY: finalY + 18,
            head: [['Data', 'Tipo', 'Prémio']],
            body: tablePremios,
            theme: 'striped',
            headStyles: { fillColor: [39, 174, 96] },
            styles: { fontSize: 9 },
            columnStyles: {
                0: { cellWidth: 30 },
                1: { cellWidth: 25 },
                2: { cellWidth: 25, fontStyle: 'bold' }
            }
        });
        finalY = doc.lastAutoTable.finalY + 6;
    } else {
        finalY = finalY + 14;
    }

    doc.setFontSize(14);
    doc.setFont(undefined, 'bold');
    const valorReceber = totalValor + totalPremiosSaida + totalBonusForaHora;
    doc.text(`VALOR A RECEBER: € ${valorReceber.toFixed(2)}`, 14, finalY + 12);
    
    // doc.save(`relatorio-ot-equipamentos-${mesAtual}.pdf`);
}

// ==================== BACKUP LOCAL (JSON) ====================
function exportarBackup() {
    try {
        const payload = {
            geradoEm: new Date().toISOString(),
            versao: 1,
            ordensTrabalho: ordensTrabalho,
            registrosLogistica: registrosLogistica,
            historicoOTPorMes: historicoOTPorMes,
            premiosFestivosPorDia: premiosFestivosPorDia,
            materiaisEstoque: materiaisEstoque,
            ordensApagadas: lerOrdensApagadas(),
        };
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `backup-app-tecnico-${new Date().toISOString().substring(0,10)}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        alert('Backup JSON exportado com sucesso! Guarde o arquivo em local seguro.');
    } catch (e) {
        console.error('Erro ao gerar backup:', e);
        alert('Falha ao gerar backup: ' + (e && e.message ? e.message : e));
    }
}

function importarBackup() {
    try {
        let input = document.getElementById('inputImportBackup');
        if (!input) {
            // fallback: cria dinamicamente se não existir
            input = document.createElement('input');
            input.type = 'file';
            input.accept = 'application/json';
            input.style.display = 'none';
            input.id = 'inputImportBackup';
            document.body.appendChild(input);
        }

        input.onchange = async (evt) => {
            const file = evt.target.files && evt.target.files[0];
            if (!file) return;

            try {
                const text = await file.text();
                const payload = JSON.parse(text);

                // Validação básica
                if (!payload || (typeof payload !== 'object')) {
                    alert('Arquivo inválido.');
                    return;
                }

                const novasOTs = Array.isArray(payload.ordensTrabalho) ? payload.ordensTrabalho : [];
                const novaLogistica = Array.isArray(payload.registrosLogistica) ? payload.registrosLogistica : [];
                const novoHistorico = (payload.historicoOTPorMes && typeof payload.historicoOTPorMes === 'object') ? payload.historicoOTPorMes : null;
                const novosPremios = (payload.premiosFestivosPorDia && typeof payload.premiosFestivosPorDia === 'object') ? payload.premiosFestivosPorDia : null;
                const novosMateriais = Array.isArray(payload.materiaisEstoque) ? payload.materiaisEstoque : null;

                if (novasOTs.length === 0 && novaLogistica.length === 0) {
                    alert('Backup não contém registros para importar.');
                    return;
                }

                const substituir = confirm('Deseja SUBSTITUIR todos os dados atuais pelos do backup?\nClique em OK para substituir.\nClique em Cancelar para mesclar (sem duplicar por id).');

                // Tombstones: mesclar um backup antigo não pode ressuscitar
                // ordem apagada; substituir é restauração explícita e fica
                // com os tombstones do próprio backup.
                const tombstonesBackup = Array.isArray(payload.ordensApagadas) ? payload.ordensApagadas : [];
                let tombstonesImport;
                if (substituir) {
                    tombstonesImport = tombstonesBackup;
                } else {
                    const mapaTomb = new Map();
                    [...lerOrdensApagadas(), ...tombstonesBackup].forEach(t => {
                        if (t && t.chave) mapaTomb.set(t.chave, t);
                    });
                    tombstonesImport = Array.from(mapaTomb.values());
                }
                const otsImportaveis = novasOTs.filter(o => o && !ordemEstaApagada(o, tombstonesImport));
                const historicoImportavel = novoHistorico ? Object.fromEntries(
                    Object.entries(novoHistorico).map(([mes, lista]) => [
                        mes,
                        (Array.isArray(lista) ? lista : []).filter(o => o && !ordemEstaApagada(o, tombstonesImport))
                    ])
                ) : null;

                if (substituir) {
                    ordensTrabalho = otsImportaveis;
                    registrosLogistica = novaLogistica;
                    if (historicoImportavel) historicoOTPorMes = historicoImportavel;
                    if (novosPremios) premiosFestivosPorDia = novosPremios;
                    if (novosMateriais) materiaisEstoque = novosMateriais;
                } else {
                    // Mesclar por id evitando duplicatas
                    const mapOT = new Map();
                    ordensTrabalho.forEach(o => mapOT.set(o.id, o));
                    otsImportaveis.forEach(o => {
                        if (!mapOT.has(o.id)) mapOT.set(o.id, o);
                    });
                    ordensTrabalho = Array.from(mapOT.values());

                    const mapLog = new Map();
                    registrosLogistica.forEach(r => mapLog.set(r.id, r));
                    novaLogistica.forEach(r => {
                        if (!mapLog.has(r.id)) mapLog.set(r.id, r);
                    });
                    registrosLogistica = Array.from(mapLog.values());

                    // Histórico/premios: por segurança, mescla por mês/chave.
                    if (historicoImportavel) {
                        historicoOTPorMes = historicoOTPorMes || {};
                        Object.keys(historicoImportavel).forEach(mes => {
                            const cur = Array.isArray(historicoOTPorMes[mes]) ? historicoOTPorMes[mes] : [];
                            const add = Array.isArray(historicoImportavel[mes]) ? historicoImportavel[mes] : [];
                            const map = new Map();
                            cur.forEach(o => o && map.set(o.id, o));
                            add.forEach(o => o && !map.has(o.id) && map.set(o.id, o));
                            historicoOTPorMes[mes] = Array.from(map.values());
                        });
                    }
                    if (novosPremios) {
                        premiosFestivosPorDia = premiosFestivosPorDia || {};
                        Object.keys(novosPremios).forEach(d => {
                            if (!premiosFestivosPorDia[d]) premiosFestivosPorDia[d] = novosPremios[d];
                        });
                    }
                    if (novosMateriais) {
                        const mapMat = new Map();
                        materiaisEstoque.forEach(m => mapMat.set(m.id, m));
                        novosMateriais.forEach(m => {
                            if (!mapMat.has(m.id)) mapMat.set(m.id, m);
                        });
                        materiaisEstoque = Array.from(mapMat.values());
                    }
                }

                // No merge, o histórico atual também respeita os tombstones.
                if (!substituir && historicoOTPorMes) {
                    Object.keys(historicoOTPorMes).forEach(mes => {
                        historicoOTPorMes[mes] = (Array.isArray(historicoOTPorMes[mes]) ? historicoOTPorMes[mes] : [])
                            .filter(o => o && !ordemEstaApagada(o, tombstonesImport));
                    });
                    ordensTrabalho = ordensTrabalho.filter(o => o && !ordemEstaApagada(o, tombstonesImport));
                }

                // Persistir
                localStorage.setItem('ordensApagadas', JSON.stringify(tombstonesImport));
                localStorage.setItem('ordensTrabalho', JSON.stringify(ordensTrabalho));
                localStorage.setItem('registrosLogistica', JSON.stringify(registrosLogistica));
                localStorage.setItem('historicoOTPorMes', JSON.stringify(historicoOTPorMes || {}));
                localStorage.setItem('premiosFestivosPorDia', JSON.stringify(premiosFestivosPorDia || {}));
                localStorage.setItem('materiaisEstoque', JSON.stringify(materiaisEstoque || []));

                notificarMudancaParaSync('importarBackup');

                // Atualizar UI
                atualizarTabela();
                atualizarResumos();
                atualizarTabelaLogistica(obterMesFiltroLogisticaAtual());
                atualizarUIFestivoPorDia();
                atualizarTabelaAlmoxarifado();
                popularSelectMateriaisOT();

                alert('Backup importado com sucesso!');
            } catch (e) {
                console.error('Erro ao importar backup:', e);
                alert('Falha ao importar backup: ' + (e && e.message ? e.message : e));
            } finally {
                // Reset para permitir importar o mesmo arquivo novamente se necessário
                evt.target.value = '';
            }
        };

        input.click();
    } catch (e) {
        console.error('Erro na preparação da importação:', e);
        alert('Não foi possível iniciar a importação: ' + (e && e.message ? e.message : e));
    }
}

// ==================== LOGÍSTICA DIÁRIA ====================

let registrosLogistica = JSON.parse(localStorage.getItem('registrosLogistica')) || [];
let registroDiaAtual = JSON.parse(localStorage.getItem('registroDiaAtual')) || null;
let logisticaEmEdicao = null;

// Retorna o mês atualmente selecionado no filtro de logística (ou o mês atual, se vazio)
function obterMesFiltroLogisticaAtual() {
    const mesInput = document.getElementById('filtroMesLogistica');
    if (mesInput && mesInput.value) return mesInput.value;
    const agora = new Date();
    return `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}`;
}

// Inicializar campos de logística ao carregar
document.addEventListener('DOMContentLoaded', function() {
    inicializarLogisticaDiaria();
    // Definir mês atual no filtro de logística (por padrão)
    const mesInput = document.getElementById('filtroMesLogistica');
    if (mesInput) {
        const agora = new Date();
        const mesAtual = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}`;
        // Predefinir valor apenas se vazio
        if (!mesInput.value) {
            mesInput.value = mesAtual;
        }
        // Limitar seleção futura: permitir retroativa, bloquear meses futuros
        mesInput.max = mesAtual;
        // Atualizar tabela conforme mês atual se ainda não filtrado
        atualizarTabelaLogistica(mesInput.value);
    }
});

function inicializarLogisticaDiaria() {
    const hoje = getHojeISO();
    const precoPadrao = parseFloat(localStorage.getItem('precoLitroPadrao')) || 0;
    
    // Definir data atual
    const campoData = document.getElementById('dataLogistica');
    if (campoData) {
        campoData.value = hoje;
    }
    
    // Verificar se existe registro do dia atual em andamento
    if (registroDiaAtual && registroDiaAtual.data === hoje) {
        // Restaurar dados do registro em andamento
        document.getElementById('kmInicial').value = registroDiaAtual.kmInicial;
        
        // NÃO preencher hora fim automaticamente - usuário clica no botão quando quiser
        
        // Se tiver abastecimento salvo, restaurar
        if (registroDiaAtual.valorAbastecimento) {
            document.getElementById('valorAbastecimento').value = registroDiaAtual.valorAbastecimento;
        }
        if (registroDiaAtual.precoLitro) {
            document.getElementById('precoLitro').value = registroDiaAtual.precoLitro;
        } else if (precoPadrao > 0) {
            document.getElementById('precoLitro').value = precoPadrao;
        }
        document.getElementById('usarLitrosManual').checked = !!registroDiaAtual.usarLitrosManual;
        if (registroDiaAtual.litrosAbastecidos) {
            document.getElementById('litrosAbastecidos').value = registroDiaAtual.litrosAbastecidos;
        }
        if (registroDiaAtual.observacoes) {
            document.getElementById('observacoesLogistica').value = registroDiaAtual.observacoes;
        }
    } else {
        // Novo dia
        if (precoPadrao > 0) {
            document.getElementById('precoLitro').value = precoPadrao;
        }
        document.getElementById('usarLitrosManual').checked = false;
    }

    atualizarModoLitrosAbastecidos();
    calcularLitrosAbastecidosAutomatico();
    calcularKMRodados();
    calcularConsumo();
}

// Atualizar campo MAC quando scanner detectar código
function atualizarMACScanner(codigo) {
    document.getElementById('macEquipamento').value = codigo;
}

// Salvar dados automaticamente quando houver mudança nos campos importantes
document.getElementById('kmInicial')?.addEventListener('change', salvarRegistroDiaAtual);
document.getElementById('valorAbastecimento')?.addEventListener('change', salvarRegistroDiaAtual);
document.getElementById('precoLitro')?.addEventListener('change', salvarRegistroDiaAtual);
document.getElementById('litrosAbastecidos')?.addEventListener('change', salvarRegistroDiaAtual);
document.getElementById('usarLitrosManual')?.addEventListener('change', salvarRegistroDiaAtual);
document.getElementById('observacoesLogistica')?.addEventListener('input', salvarRegistroDiaAtual);

function salvarRegistroDiaAtual() {
    const hoje = getHojeISO();
    const dataForm = document.getElementById('dataLogistica').value;
    
    // Só salva automaticamente se for o dia atual
    if (dataForm === hoje) {
        registroDiaAtual = {
            data: dataForm,
            kmInicial: parseFloat(document.getElementById('kmInicial').value) || 0,
            valorAbastecimento: parseFloat(document.getElementById('valorAbastecimento').value) || 0,
            precoLitro: parseFloat(document.getElementById('precoLitro').value) || 0,
            usarLitrosManual: !!document.getElementById('usarLitrosManual').checked,
            litrosAbastecidos: parseFloat(document.getElementById('litrosAbastecidos').value) || 0,
            observacoes: document.getElementById('observacoesLogistica').value || ''
        };

        if (registroDiaAtual.precoLitro > 0) {
            localStorage.setItem('precoLitroPadrao', String(registroDiaAtual.precoLitro));
        }
        
        localStorage.setItem('registroDiaAtual', JSON.stringify(registroDiaAtual));
        notificarMudancaParaSync('registroDiaAtual');
    }
}

// Atualizar hora fim automaticamente quando abrir a aba
function mostrarAba(aba) {
    // Esconder todas as abas
    document.querySelectorAll('.tab-content').forEach(tab => {
        tab.classList.remove('active');
    });
    
    // Remover classe active de todos os botões
    document.querySelectorAll('.tab-button').forEach(btn => {
        btn.classList.remove('active');
    });
    
    const mapa = {
        ordens: { tabId: 'aba-ordens', btnId: 'tab-btn-ordens' },
        logistica: { tabId: 'aba-logistica', btnId: 'tab-btn-logistica' },
        analise: { tabId: 'aba-analise', btnId: 'tab-btn-analise' },
        comparacao: { tabId: 'aba-comparacao', btnId: 'tab-btn-comparacao' },
        almoxarifado: { tabId: 'aba-almoxarifado', btnId: 'tab-btn-almoxarifado' }
    };

    const alvo = mapa[aba] || mapa.ordens;
    const tabEl = document.getElementById(alvo.tabId);
    const btnEl = document.getElementById(alvo.btnId);
    if (tabEl) tabEl.classList.add('active');
    if (btnEl) btnEl.classList.add('active');

    if (aba === 'almoxarifado') {
        atualizarTabelaAlmoxarifado();
    }

    if (aba === 'logistica') {
        // Respeitar o filtro de mês atualmente selecionado (não resetar para "todos os meses")
        const mesInput = document.getElementById('filtroMesLogistica');
        let mesFiltro = mesInput ? mesInput.value : null;
        if (mesInput && !mesFiltro) {
            const agora = new Date();
            mesFiltro = `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}`;
            mesInput.value = mesFiltro;
        }
        atualizarTabelaLogistica(mesFiltro);
        // NÃO atualizar hora fim automaticamente - usuário clica no botão quando quiser
    }
    if (aba === 'analise') {
        // Preencher mês atual e mês anterior e comparar automaticamente
        try {
            const hoje = new Date();
            const mesAtual = hoje.getFullYear() + '-' + String(hoje.getMonth()+1).padStart(2,'0');
            const anterior = new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1);
            const mesAnterior = anterior.getFullYear() + '-' + String(anterior.getMonth()+1).padStart(2,'0');
            const mA = document.getElementById('analise-mesA');
            const mB = document.getElementById('analise-mesB');
            if (mA && !mA.value) mA.value = mesAnterior;
            if (mB && !mB.value) mB.value = mesAtual;
            compararMesesCompleto();
        } catch(e) { console.warn('Erro ao gerar análise automática:', e); }
    }
}

// --- Análise: semana, semana anterior e mês anterior ---
function parseISODate(d) {
    if (!d) return null;
    // ot.data já pode vir com hora embutida (ex: "2026-07-11T00:00:00").
    // Nesse caso, usar apenas os 10 primeiros caracteres (YYYY-MM-DD) antes de anexar T00:00:00,
    // evitando strings inválidas como "2026-07-11T00:00:00T00:00:00".
    const soData = String(d).slice(0, 10);
    return new Date(soData + 'T00:00:00');
}

function startOfWeek(date) {
    const d = new Date(date);
    const day = (d.getDay() + 6) % 7; // make Monday=0
    d.setDate(d.getDate() - day);
    d.setHours(0,0,0,0);
    return d;
}

function endOfWeek(date) {
    const s = startOfWeek(date);
    s.setDate(s.getDate() + 6);
    s.setHours(23,59,59,999);
    return s;
}

function sumarizarOTs(ots) {
    const summary = {
        totalCount: 0,
        totalValue: 0,
        byTipo: {}
    };
    ots.forEach(o => {
        const val = Number(o.valorServico) || 0;
        summary.totalCount += 1;
        summary.totalValue += val;
        const tipo = o.tipoTrabalho || 'outro';
        if (!summary.byTipo[tipo]) summary.byTipo[tipo] = { count:0, value:0 };
        summary.byTipo[tipo].count += 1;
        summary.byTipo[tipo].value += val;
    });
    return summary;
}

function formatMoney(v) {
    return (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function obterOTsFiltradas(inicioDate, fimDate, diasSemanaArr) {
    const raw = localStorage.getItem('ordensTrabalho');
    if (!raw) return [];
    let arr = [];
    try { arr = JSON.parse(raw) || []; } catch(e){ arr = []; }
    return arr.filter(o => {
        if (!o || !o.data) return false;
        const dt = parseISODate(o.data);
        if (!dt) return false;
        if (dt < inicioDate || dt > fimDate) return false;
        if (Array.isArray(diasSemanaArr) && diasSemanaArr.length) {
            const dow = dt.getDay(); // 0=Sun .. 6=Sat
            if (!diasSemanaArr.includes(String(dow))) return false;
        }
        return true;
    });
}

function gerarAnalise() {
    // read inputs
    const inicioStr = document.getElementById('analise-data-inicio').value;
    const fimStr = document.getElementById('analise-data-fim').value;
    const diasSelect = document.getElementById('analise-dias-semana');
    const diasSemanaArr = [];
    if (diasSelect) {
        Array.from(diasSelect.selectedOptions).forEach(o => diasSemanaArr.push(o.value));
    }
    if (!inicioStr || !fimStr) {
        document.getElementById('analise-resultados').innerHTML = '<div class="aviso">Escolha data início e fim (uma semana recomendada).</div>';
        return;
    }

    const inicioDate = parseISODate(inicioStr);
    const fimDate = parseISODate(fimStr);

    // ensure week boundaries
    const semanaInicio = startOfWeek(inicioDate);
    const semanaFim = endOfWeek(inicioDate);

    const semanaAnteriorInicio = new Date(semanaInicio);
    semanaAnteriorInicio.setDate(semanaInicio.getDate() - 7);
    const semanaAnteriorFim = endOfWeek(semanaAnteriorInicio);

    // same week in previous month: approximate by subtracting 1 month from semanaInicio
    const mesAnteriorDate = new Date(semanaInicio);
    mesAnteriorDate.setMonth(mesAnteriorDate.getMonth() -1);
    const semanaMesAnteriorInicio = startOfWeek(mesAnteriorDate);
    const semanaMesAnteriorFim = endOfWeek(semanaMesAnteriorInicio);

    const otsSemana = obterOTsFiltradas(semanaInicio, semanaFim, diasSemanaArr);
    const otsSemanaAnterior = obterOTsFiltradas(semanaAnteriorInicio, semanaAnteriorFim, diasSemanaArr);
    const otsSemanaMesAnterior = obterOTsFiltradas(semanaMesAnteriorInicio, semanaMesAnteriorFim, diasSemanaArr);

    const sumA = sumarizarOTs(otsSemana);
    const sumB = sumarizarOTs(otsSemanaAnterior);
    const sumC = sumarizarOTs(otsSemanaMesAnterior);

    // render
    const out = [];
    out.push('<div class="acomp-summary">');
    out.push('<div class="acomp-card"><h3>Semana selecionada</h3>');
    out.push('<div>Nº OTs: <strong>' + sumA.totalCount + '</strong></div>');
    out.push('<div>Valor total: <strong>' + formatMoney(sumA.totalValue) + '</strong></div>');
    out.push('</div>');
    out.push('<div class="acomp-card"><h3>Semana anterior</h3>');
    out.push('<div>Nº OTs: <strong>' + sumB.totalCount + '</strong></div>');
    out.push('<div>Valor total: <strong>' + formatMoney(sumB.totalValue) + '</strong></div>');
    out.push('</div>');
    out.push('<div class="acomp-card"><h3>Semana (mês anterior)</h3>');
    out.push('<div>Nº OTs: <strong>' + sumC.totalCount + '</strong></div>');
    out.push('<div>Valor total: <strong>' + formatMoney(sumC.totalValue) + '</strong></div>');
    out.push('</div>');
    out.push('</div>');

    // breakdown by tipoTrabalho: collect union of tipos
    const tiposSet = new Set([].concat(Object.keys(sumA.byTipo), Object.keys(sumB.byTipo), Object.keys(sumC.byTipo)));
    const tipos = Array.from(tiposSet);
    out.push('<h3>Detalhamento por tipo de trabalho</h3>');
    out.push('<table class="acomp-results-table"><thead><tr><th>Tipo</th><th>Qtd (sem)</th><th>Valor (sem)</th><th>Qtd (sem ant)</th><th>Valor (sem ant)</th><th>Qtd (mês ant)</th><th>Valor (mês ant)</th></tr></thead><tbody>');
    tipos.forEach(t => {
        const a = sumA.byTipo[t] || {count:0, value:0};
        const b = sumB.byTipo[t] || {count:0, value:0};
        const c = sumC.byTipo[t] || {count:0, value:0};
        out.push('<tr>');
        out.push('<td>' + formatarTipoTrabalho(t) + '</td>');
        out.push('<td>' + a.count + '</td>');
        out.push('<td>' + formatMoney(a.value) + '</td>');
        out.push('<td>' + b.count + '</td>');
        out.push('<td>' + formatMoney(b.value) + '</td>');
        out.push('<td>' + c.count + '</td>');
        out.push('<td>' + formatMoney(c.value) + '</td>');
        out.push('</tr>');
    });
    out.push('</tbody></table>');

    document.getElementById('analise-resultados').innerHTML = out.join('');
}

// Chart instances holders
window._analiseCharts = { count: null, value: null };

function buildWeekSeriesFromDate(refDate, diasSemanaArr) {
    const start = startOfWeek(refDate);
    const labels = [];
    const days = [];
    for (let i = 0; i < 7; i++) {
        const d = new Date(start);
        d.setDate(start.getDate() + i);
        labels.push(d.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' }));
        days.push(new Date(d));
    }
    // compute counts and sums per day
    const counts = Array(7).fill(0);
    const sums = Array(7).fill(0);
    const raw = localStorage.getItem('ordensTrabalho');
    let arr = [];
    try { arr = JSON.parse(raw) || []; } catch(e){ arr = []; }
    arr.forEach(o => {
        if (!o || !o.data) return;
        const dt = parseISODate(o.data);
        if (!dt) return;
        // match exact day in this week
        for (let i = 0; i < days.length; i++) {
            const d0 = days[i];
            if (dt.getFullYear() === d0.getFullYear() && dt.getMonth() === d0.getMonth() && dt.getDate() === d0.getDate()) {
                if (Array.isArray(diasSemanaArr) && diasSemanaArr.length) {
                    const dow = dt.getDay();
                    if (!diasSemanaArr.includes(String(dow))) return;
                }
                counts[i] += 1;
                sums[i] += Number(o.valorServico) || 0;
            }
        }
    });
    return { labels, counts, sums, start, end: endOfWeek(start) };
}

function gerarAnaliseGrafica() {
    const refStr = document.getElementById('analise-ref-data').value;
    const diasSel = document.getElementById('analise-ref-dias');
    const dias = [];
    if (diasSel) Array.from(diasSel.selectedOptions).forEach(o => dias.push(o.value));
    if (!refStr) {
        alert('Escolha uma data de referência para analisar a semana.');
        return;
    }

    const refDate = parseISODate(refStr);
    const weekA = buildWeekSeriesFromDate(refDate, dias);

    const prevWeekDate = new Date(refDate);
    prevWeekDate.setDate(prevWeekDate.getDate() - 7);
    const weekPrev = buildWeekSeriesFromDate(prevWeekDate, dias);

    const prevMonthDate = new Date(refDate);
    prevMonthDate.setMonth(prevMonthDate.getMonth() - 1);
    const weekPrevMonth = buildWeekSeriesFromDate(prevMonthDate, dias);

    // render summary numbers
    const sumA = weekA.counts.reduce((s,n)=>s+n,0);
    const valA = weekA.sums.reduce((s,n)=>s+n,0);
    const sumB = weekPrev.counts.reduce((s,n)=>s+n,0);
    const valB = weekPrev.sums.reduce((s,n)=>s+n,0);
    const sumC = weekPrevMonth.counts.reduce((s,n)=>s+n,0);
    const valC = weekPrevMonth.sums.reduce((s,n)=>s+n,0);

    const summaryHtml = [];
    summaryHtml.push('<div class="acomp-summary">');
    summaryHtml.push(`<div class="acomp-card"><h3>Semana selecionada</h3><div>OTs: <strong>${sumA}</strong></div><div>Valor: <strong>${formatMoney(valA)}</strong></div></div>`);
    summaryHtml.push(`<div class="acomp-card"><h3>Semana anterior</h3><div>OTs: <strong>${sumB}</strong></div><div>Valor: <strong>${formatMoney(valB)}</strong></div></div>`);
    summaryHtml.push(`<div class="acomp-card"><h3>Semana (mês anterior)</h3><div>OTs: <strong>${sumC}</strong></div><div>Valor: <strong>${formatMoney(valC)}</strong></div></div>`);
    summaryHtml.push('</div>');
    document.getElementById('analise-summary').innerHTML = summaryHtml.join('');

    // breakdown by tipoTrabalho for each period (use existing summarizer with obterOTsFiltradas)
    const aOTs = obterOTsFiltradas(weekA.start, weekA.end, dias);
    const bOTs = obterOTsFiltradas(weekPrev.start, weekPrev.end, dias);
    const cOTs = obterOTsFiltradas(weekPrevMonth.start, weekPrevMonth.end, dias);
    const sa = sumarizarOTs(aOTs);
    const sb = sumarizarOTs(bOTs);
    const sc = sumarizarOTs(cOTs);

    const tiposSet = new Set([].concat(Object.keys(sa.byTipo), Object.keys(sb.byTipo), Object.keys(sc.byTipo)));
    const tipos = Array.from(tiposSet);
    const rows = [];
    rows.push('<table class="acomp-results-table"><thead><tr><th>Tipo</th><th>Qtd Sem</th><th>Valor Sem</th><th>Qtd Sem Ant</th><th>Valor Sem Ant</th><th>Qtd Mês Ant</th><th>Valor Mês Ant</th></tr></thead><tbody>');
    tipos.forEach(t => {
        const a = sa.byTipo[t] || {count:0, value:0};
        const b = sb.byTipo[t] || {count:0, value:0};
        const c = sc.byTipo[t] || {count:0, value:0};
        rows.push('<tr>');
        rows.push('<td>' + formatarTipoTrabalho(t) + '</td>');
        rows.push('<td>' + a.count + '</td>');
        rows.push('<td>' + formatMoney(a.value) + '</td>');
        rows.push('<td>' + b.count + '</td>');
        rows.push('<td>' + formatMoney(b.value) + '</td>');
        rows.push('<td>' + c.count + '</td>');
        rows.push('<td>' + formatMoney(c.value) + '</td>');
        rows.push('</tr>');
    });
    rows.push('</tbody></table>');
    document.getElementById('analise-breakdown').innerHTML = rows.join('');

    // Draw charts using Chart.js
    // destroy previous instances
    try { if (window._analiseCharts.count) window._analiseCharts.count.destroy(); } catch(e){}
    try { if (window._analiseCharts.value) window._analiseCharts.value.destroy(); } catch(e){}

    const ctxCount = document.getElementById('chart-ordens-count').getContext('2d');
    window._analiseCharts.count = new Chart(ctxCount, {
        type: 'bar',
        data: {
            labels: weekA.labels,
            datasets: [
                { label: 'Semana (selecionada)', data: weekA.counts, backgroundColor: 'rgba(54,162,235,0.8)' },
                { label: 'Semana anterior', data: weekPrev.counts, backgroundColor: 'rgba(153,102,255,0.7)' },
                { label: 'Semana (mês anterior)', data: weekPrevMonth.counts, backgroundColor: 'rgba(255,159,64,0.7)' }
            ]
        },
        options: {
            responsive: true,
            scales: { y: { beginAtZero: true } },
            plugins: { legend: { position: 'top' } }
        }
    });

    const ctxVal = document.getElementById('chart-ordens-valor').getContext('2d');
    window._analiseCharts.value = new Chart(ctxVal, {
        type: 'bar',
        data: {
            labels: weekA.labels,
            datasets: [
                { label: 'Semana (selecionada)', data: weekA.sums, backgroundColor: 'rgba(40,167,69,0.8)' },
                { label: 'Semana anterior', data: weekPrev.sums, backgroundColor: 'rgba(23,162,184,0.7)' },
                { label: 'Semana (mês anterior)', data: weekPrevMonth.sums, backgroundColor: 'rgba(255,193,7,0.7)' }
            ]
        },
        options: {
            responsive: true,
            scales: { y: { beginAtZero: true, ticks: { callback: function(v){ return v.toLocaleString('pt-BR',{style:'currency',currency:'BRL'}); } } } },
            plugins: { legend: { position: 'top' } }
        }
    });
}

function limparAnaliseGrafica() {
    document.getElementById('analise-ref-data').value = '';
    document.getElementById('analise-ref-dias').selectedIndex = -1;
    document.getElementById('analise-summary').innerHTML = '';
    document.getElementById('analise-breakdown').innerHTML = '';
    try { if (window._analiseCharts.count) window._analiseCharts.count.destroy(); } catch(e){}
    try { if (window._analiseCharts.value) window._analiseCharts.value.destroy(); } catch(e){}
}

// ================== Comparar Semana de um Mês com Semana de Outro Mês ==================
window._semanasCharts = { count: null, value: null };

function compararSemanasEntreMeses() {
    const d1Str = document.getElementById('analise-semana1-data').value;
    const d2Str = document.getElementById('analise-semana2-data').value;
    if (!d1Str || !d2Str) {
        alert('Escolha uma data dentro de cada semana que deseja comparar.');
        return;
    }
    const d1 = parseISODate(d1Str);
    const d2 = parseISODate(d2Str);
    const week1 = buildWeekSeriesFromDate(d1, []);
    const week2 = buildWeekSeriesFromDate(d2, []);

    const total1Count = week1.counts.reduce((s,n)=>s+n,0);
    const total1Valor = week1.sums.reduce((s,n)=>s+n,0);
    const total2Count = week2.counts.reduce((s,n)=>s+n,0);
    const total2Valor = week2.sums.reduce((s,n)=>s+n,0);

    const label1 = `Semana de ${week1.start.toLocaleDateString('pt-BR')} a ${week1.end.toLocaleDateString('pt-BR')}`;
    const label2 = `Semana de ${week2.start.toLocaleDateString('pt-BR')} a ${week2.end.toLocaleDateString('pt-BR')}`;

    const deltaCount = total1Count - total2Count;
    const deltaValor = total1Valor - total2Valor;
    const pctCount = total2Count > 0 ? ((deltaCount / total2Count) * 100).toFixed(1) : 'N/A';
    const pctValor = total2Valor > 0 ? ((deltaValor / total2Valor) * 100).toFixed(1) : 'N/A';

    const summaryHtml = [];
    summaryHtml.push('<div class="acomp-summary">');
    summaryHtml.push(`<div class="acomp-card"><h3>${label1}</h3><div>OTs: <strong>${total1Count}</strong></div><div>Valor: <strong>${formatMoney(total1Valor)}</strong></div></div>`);
    summaryHtml.push(`<div class="acomp-card"><h3>${label2}</h3><div>OTs: <strong>${total2Count}</strong></div><div>Valor: <strong>${formatMoney(total2Valor)}</strong></div></div>`);
    const corCount = deltaCount >= 0 ? '#27ae60' : '#e74c3c';
    const corValor = deltaValor >= 0 ? '#27ae60' : '#e74c3c';
    summaryHtml.push(`<div class="acomp-card"><h3>Diferença</h3><div>OTs: <strong style="color:${corCount};">${deltaCount >= 0 ? '+' : ''}${deltaCount} (${pctCount}${pctCount!=='N/A' ? '%' : ''})</strong></div><div>Valor: <strong style="color:${corValor};">${deltaValor >= 0 ? '+' : ''}${formatMoney(deltaValor)} (${pctValor}${pctValor!=='N/A' ? '%' : ''})</strong></div></div>`);
    summaryHtml.push('</div>');
    document.getElementById('analise-semanas-summary').innerHTML = summaryHtml.join('');

    // breakdown por tipo de trabalho
    const ots1 = obterOTsFiltradas(week1.start, week1.end, []);
    const ots2 = obterOTsFiltradas(week2.start, week2.end, []);
    const s1 = sumarizarOTs(ots1);
    const s2 = sumarizarOTs(ots2);
    const tipos = Array.from(new Set([].concat(Object.keys(s1.byTipo), Object.keys(s2.byTipo))));
    const rows = [];
    rows.push('<table class="acomp-results-table"><thead><tr><th>Tipo</th><th>Qtd ' + label1 + '</th><th>Valor</th><th>Qtd ' + label2 + '</th><th>Valor</th></tr></thead><tbody>');
    tipos.forEach(t => {
        const a = s1.byTipo[t] || {count:0, value:0};
        const b = s2.byTipo[t] || {count:0, value:0};
        rows.push(`<tr><td>${formatarTipoTrabalho(t)}</td><td>${a.count}</td><td>${formatMoney(a.value)}</td><td>${b.count}</td><td>${formatMoney(b.value)}</td></tr>`);
    });
    rows.push('</tbody></table>');
    document.getElementById('analise-semanas-breakdown').innerHTML = rows.join('');

    // charts
    try { if (window._semanasCharts.count) window._semanasCharts.count.destroy(); } catch(e){}
    try { if (window._semanasCharts.value) window._semanasCharts.value.destroy(); } catch(e){}

    const ctxCount = document.getElementById('chart-semanas-count').getContext('2d');
    window._semanasCharts.count = new Chart(ctxCount, {
        type: 'bar',
        data: {
            labels: ['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'],
            datasets: [
                { label: label1, data: week1.counts, backgroundColor: 'rgba(54,162,235,0.8)' },
                { label: label2, data: week2.counts, backgroundColor: 'rgba(255,99,132,0.7)' }
            ]
        },
        options: { responsive: true, scales: { y: { beginAtZero: true } }, plugins: { legend: { position: 'top' } } }
    });

    const ctxVal = document.getElementById('chart-semanas-valor').getContext('2d');
    window._semanasCharts.value = new Chart(ctxVal, {
        type: 'bar',
        data: {
            labels: ['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'],
            datasets: [
                { label: label1, data: week1.sums, backgroundColor: 'rgba(40,167,69,0.8)' },
                { label: label2, data: week2.sums, backgroundColor: 'rgba(230,126,34,0.7)' }
            ]
        },
        options: {
            responsive: true,
            scales: { y: { beginAtZero: true, ticks: { callback: function(v){ return v.toLocaleString('pt-BR',{style:'currency',currency:'BRL'}); } } } },
            plugins: { legend: { position: 'top' } }
        }
    });
}

function limparComparacaoSemanas() {
    document.getElementById('analise-semana1-data').value = '';
    document.getElementById('analise-semana2-data').value = '';
    document.getElementById('analise-semanas-summary').innerHTML = '';
    document.getElementById('analise-semanas-breakdown').innerHTML = '';
    try { if (window._semanasCharts.count) window._semanasCharts.count.destroy(); } catch(e){}
    try { if (window._semanasCharts.value) window._semanasCharts.value.destroy(); } catch(e){}
}

// ================== Comparação Mês a Mês ==================
window._mesesChart = null;

function obterOTsDoMes(anoMesStr) {
    // anoMesStr formato "YYYY-MM"
    const raw = localStorage.getItem('ordensTrabalho');
    let arr = [];
    try { arr = JSON.parse(raw) || []; } catch(e){ arr = []; }
    return arr.filter(o => {
        if (!o || !o.data) return false;
        return String(o.data).slice(0,7) === anoMesStr;
    });
}

function calcularSemanasDoMes(anoMesStr, otsDoMes) {
    // Gera todas as semanas (Segunda a Domingo) que tocam o mês, na ordem cronológica,
    // e soma as OTs de cada semana. Semanas sem OT aparecem com 0.
    const [ano, mes] = anoMesStr.split('-').map(Number);
    const primeiroDia = new Date(ano, mes - 1, 1);
    const ultimoDia = new Date(ano, mes, 0); // último dia do mês

    const semanas = [];
    let cursor = startOfWeek(primeiroDia);
    while (cursor <= ultimoDia) {
        const start = new Date(cursor);
        const end = endOfWeek(start);
        semanas.push({ start, end, count: 0, value: 0 });
        cursor = new Date(cursor);
        cursor.setDate(cursor.getDate() + 7);
    }

    otsDoMes.forEach(o => {
        const dt = parseISODate(o.data);
        if (!dt) return;
        for (const s of semanas) {
            if (dt >= s.start && dt <= s.end) {
                s.count += 1;
                s.value += Number(o.valorServico) || 0;
                break;
            }
        }
    });

    return semanas.map(s => ({
        periodo: `${formatarDataCurta(s.start)} a ${formatarDataCurta(s.end)}`,
        count: s.count,
        value: s.value
    }));
}

function formatarDataCurta(d) {
    return String(d.getDate()).padStart(2,'0') + '/' + String(d.getMonth()+1).padStart(2,'0');
}

function compararMesesCompleto() {
    const mesA = document.getElementById('analise-mesA').value;
    const mesB = document.getElementById('analise-mesB').value;
    if (!mesA || !mesB) {
        alert('Escolha o Mês A e o Mês B para comparar.');
        return;
    }

    const otsA = obterOTsDoMes(mesA);
    const otsB = obterOTsDoMes(mesB);
    const sumA = sumarizarOTs(otsA);
    const sumB = sumarizarOTs(otsB);

    const labelA = formatarMesLabel(mesA);
    const labelB = formatarMesLabel(mesB);

    // Diferença sempre calculada como (mês mais recente - mês mais antigo),
    // para que vermelho/negativo sempre signifique "o mês mais recente fez menos".
    const mesAMaisRecenteResumo = mesA >= mesB;
    const baseCount = mesAMaisRecenteResumo ? sumB.totalCount : sumA.totalCount;
    const baseValor = mesAMaisRecenteResumo ? sumB.totalValue : sumA.totalValue;
    const deltaCount = mesAMaisRecenteResumo ? (sumA.totalCount - sumB.totalCount) : (sumB.totalCount - sumA.totalCount);
    const deltaValor = mesAMaisRecenteResumo ? (sumA.totalValue - sumB.totalValue) : (sumB.totalValue - sumA.totalValue);
    const pctCount = baseCount > 0 ? ((deltaCount / baseCount) * 100).toFixed(1) : 'N/A';
    const pctValor = baseValor > 0 ? ((deltaValor / baseValor) * 100).toFixed(1) : 'N/A';

    const summaryHtml = [];
    summaryHtml.push('<div class="acomp-summary">');
    summaryHtml.push(`<div class="acomp-card"><h3>${labelA}</h3><div>OTs: <strong>${sumA.totalCount}</strong></div><div>Valor: <strong>${formatMoney(sumA.totalValue)}</strong></div></div>`);
    summaryHtml.push(`<div class="acomp-card"><h3>${labelB}</h3><div>OTs: <strong>${sumB.totalCount}</strong></div><div>Valor: <strong>${formatMoney(sumB.totalValue)}</strong></div></div>`);
    const corCount = deltaCount > 0 ? '#27ae60' : (deltaCount < 0 ? '#e74c3c' : '#888');
    const corValor = deltaValor > 0 ? '#27ae60' : (deltaValor < 0 ? '#e74c3c' : '#888');
    const sinalCountResumo = deltaCount > 0 ? '+' : (deltaCount < 0 ? '−' : '');
    const sinalValorResumo = deltaValor > 0 ? '+' : (deltaValor < 0 ? '−' : '');
    summaryHtml.push(`<div class="acomp-card"><h3>Diferença</h3><div>OTs: <strong style="color:${corCount};">${sinalCountResumo}${Math.abs(deltaCount)} (${pctCount}${pctCount!=='N/A' ? '%' : ''})</strong></div><div>Valor: <strong style="color:${corValor};">${sinalValorResumo}${formatMoney(Math.abs(deltaValor))} (${pctValor}${pctValor!=='N/A' ? '%' : ''})</strong></div></div>`);
    summaryHtml.push('</div>');
    document.getElementById('analise-meses-summary').innerHTML = summaryHtml.join('');

    // breakdown por tipo
    const tipos = Array.from(new Set([].concat(Object.keys(sumA.byTipo), Object.keys(sumB.byTipo))));
    const rows = [];
    rows.push('<div class="table-scroll-wrapper">');
    rows.push(`<table class="acomp-results-table"><thead><tr><th>Tipo</th><th>Qtd ${labelA}</th><th>Valor</th><th>Qtd ${labelB}</th><th>Valor</th></tr></thead><tbody>`);
    tipos.forEach(t => {
        const a = sumA.byTipo[t] || {count:0, value:0};
        const b = sumB.byTipo[t] || {count:0, value:0};
        rows.push(`<tr><td>${formatarTipoTrabalho(t)}</td><td>${a.count}</td><td>${formatMoney(a.value)}</td><td>${b.count}</td><td>${formatMoney(b.value)}</td></tr>`);
    });
    rows.push('</tbody></table>');
    rows.push('</div>');
    document.getElementById('analise-meses-breakdown').innerHTML = rows.join('');

    // breakdown por semana (semana 1, 2, 3... dentro de cada mês)
    const semanasA = calcularSemanasDoMes(mesA, otsA);
    const semanasB = calcularSemanasDoMes(mesB, otsB);
    const maxSemanas = Math.max(semanasA.length, semanasB.length);
    // Determinar qual mês é o mais recente cronologicamente, para que a
    // diferença sempre reflita "mês mais recente comparado ao mês anterior"
    // (ex: Julho vs Junho -> se Julho fez menos, mostra negativo/vermelho;
    // se Julho fez mais, mostra positivo/verde).
    const mesAMaisRecente = mesA >= mesB; // formato "YYYY-MM" compara corretamente como string
    const rowsSem = [];
    rowsSem.push(`<h3 style="margin-top:16px;">Detalhamento Semana a Semana</h3>`);
    rowsSem.push('<div class="table-scroll-wrapper">');
    rowsSem.push(`<table class="acomp-results-table"><thead><tr>
        <th>Semana</th>
        <th>${labelA}</th><th>Qtd</th><th>Valor</th>
        <th>${labelB}</th><th>Qtd</th><th>Valor</th>
        <th>Dif. Qtd</th><th>Dif. Valor</th>
    </tr></thead><tbody>`);
    for (let i = 0; i < maxSemanas; i++) {
        const sa = semanasA[i] || { periodo: '-', count: 0, value: 0 };
        const sb = semanasB[i] || { periodo: '-', count: 0, value: 0 };
        // Diferença sempre calculada como (mês mais recente - mês mais antigo)
        const difCount = mesAMaisRecente ? (sa.count - sb.count) : (sb.count - sa.count);
        const difValue = mesAMaisRecente ? (sa.value - sb.value) : (sb.value - sa.value);
        const corCount = difCount > 0 ? '#27ae60' : (difCount < 0 ? '#e74c3c' : '#888');
        const corValue = difValue > 0 ? '#27ae60' : (difValue < 0 ? '#e74c3c' : '#888');
        const sinalCount = difCount > 0 ? '+' : (difCount < 0 ? '−' : '');
        const sinalValue = difValue > 0 ? '+' : (difValue < 0 ? '−' : '');
        rowsSem.push('<tr>');
        rowsSem.push(`<td>Semana ${i+1}</td>`);
        rowsSem.push(`<td>${sa.periodo}</td>`);
        rowsSem.push(`<td>${sa.count}</td>`);
        rowsSem.push(`<td>${formatMoney(sa.value)}</td>`);
        rowsSem.push(`<td>${sb.periodo}</td>`);
        rowsSem.push(`<td>${sb.count}</td>`);
        rowsSem.push(`<td>${formatMoney(sb.value)}</td>`);
        rowsSem.push(`<td style="color:${corCount}; font-weight:700;">${sinalCount}${Math.abs(difCount)}</td>`);
        rowsSem.push(`<td style="color:${corValue}; font-weight:700;">${sinalValue}${formatMoney(Math.abs(difValue))}</td>`);
        rowsSem.push('</tr>');
    }
    rowsSem.push('</tbody></table>');
    rowsSem.push('</div>');
    document.getElementById('analise-meses-breakdown').insertAdjacentHTML('beforeend', rowsSem.join(''));

    // chart
    try { if (window._mesesChart) window._mesesChart.destroy(); } catch(e){}
    const ctx = document.getElementById('chart-meses-valor').getContext('2d');
    window._mesesChart = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: [labelA, labelB],
            datasets: [
                { label: 'Nº de OTs', data: [sumA.totalCount, sumB.totalCount], backgroundColor: 'rgba(54,162,235,0.8)', yAxisID: 'y' },
                { label: 'Valor (€)', data: [sumA.totalValue, sumB.totalValue], backgroundColor: 'rgba(40,167,69,0.8)', yAxisID: 'y1' }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            resizeDelay: 200,
            devicePixelRatio: 1,
            animation: false,
            interaction: { mode: 'index', intersect: false },
            scales: {
                y: { type: 'linear', position: 'left', beginAtZero: true, title: { display: true, text: 'Nº OTs' } },
                y1: { type: 'linear', position: 'right', beginAtZero: true, grid: { drawOnChartArea: false }, title: { display: true, text: 'Valor (€)' }, ticks: { callback: function(v){ return v.toLocaleString('pt-BR',{style:'currency',currency:'BRL'}); } } }
            },
            plugins: { legend: { position: 'top' } }
        }
    });
}

function formatarMesLabel(anoMesStr) {
    const [ano, mes] = anoMesStr.split('-');
    const nomes = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
    const idx = parseInt(mes, 10) - 1;
    return (nomes[idx] || mes) + '/' + ano;
}

function limparComparacaoMeses() {
    document.getElementById('analise-mesA').value = '';
    document.getElementById('analise-mesB').value = '';
    document.getElementById('analise-meses-summary').innerHTML = '';
    document.getElementById('analise-meses-breakdown').innerHTML = '';
    try { if (window._mesesChart) window._mesesChart.destroy(); } catch(e){}
}

// Atualizar data e hora quando mudar manualmente a data
document.getElementById('dataLogistica')?.addEventListener('change', function() {
    const dataSelecionada = this.value;
    const hoje = getHojeISO();
    
    if (dataSelecionada !== hoje) {
        // Data retroativa - limpar campos
        document.getElementById('kmInicial').value = '';
        document.getElementById('kmFinal').value = '';
        document.getElementById('valorAbastecimento').value = '';
        document.getElementById('precoLitro').value = '';
        document.getElementById('usarLitrosManual').checked = false;
        document.getElementById('litrosAbastecidos').value = '';
        document.getElementById('observacoesLogistica').value = '';
        atualizarModoLitrosAbastecidos();
        calcularConsumo();
    } else {
        // Voltou para hoje - restaurar registro do dia
        inicializarLogisticaDiaria();
    }
});

// Calcular KM rodados
function parseDecimalInput(val) {
    if (val === undefined || val === null) return 0;
    const texto = String(val).trim();
    if (!texto) return 0;

    if (texto.includes(',') && texto.includes('.')) {
        const normalizado = texto.replace(/\./g, '').replace(',', '.');
        return parseFloat(normalizado) || 0;
    }

    return parseFloat(texto.replace(',', '.')) || 0;
}

function formatarKm(valor) {
    const n = parseFloat(valor) || 0;
    if (Number.isInteger(n)) return String(n);
    return n.toFixed(3).replace(/\.0+$/, '').replace(/(\.\d*?)0+$/, '$1');
}

document.getElementById('kmFinal')?.addEventListener('input', calcularKMRodados);
document.getElementById('kmInicial')?.addEventListener('input', calcularKMRodados);
document.getElementById('kmInicial')?.addEventListener('change', function() {
    const kmInicialAtual = parseDecimalInput(document.getElementById('kmInicial')?.value);
    const dataAtual = document.getElementById('dataLogistica')?.value || getHojeISO();
    if (kmInicialAtual > 0) {
        atualizarRegistroAnteriorPendente(kmInicialAtual, dataAtual, logisticaEmEdicao);
    }
    salvarRegistroDiaAtual();
});

function ordenarRegistrosLogisticaAsc(lista) {
    return [...lista].sort((a, b) => {
        const dataA = String(a.data || '');
        const dataB = String(b.data || '');
        if (dataA === dataB) {
            return (parseInt(a.id, 10) || 0) - (parseInt(b.id, 10) || 0);
        }
        return dataA.localeCompare(dataB);
    });
}

function atualizarRegistroAnteriorPendente(kmInicialAtual, dataAtualISO, registroIgnorarId = null) {
    const consumoPadrao = obterConsumoConfigurado();
    const candidatos = registrosLogistica.filter(reg => {
        const kmIni = parseFloat(reg.kmInicial) || 0;
        const kmFim = parseFloat(reg.kmFinal) || 0;
        const pendente = !(kmFim > kmIni);
        const naoIgnorar = (registroIgnorarId === null || Number(reg.id) !== Number(registroIgnorarId));
        // Só pode fechar registro anterior (km inicial menor que o atual)
        return naoIgnorar && kmIni > 0 && pendente && kmIni < kmInicialAtual && String(reg.data || '') <= String(dataAtualISO || '');
    });

    if (candidatos.length === 0) return;

    const ultimoPendente = ordenarRegistrosLogisticaAsc(candidatos).pop();
    if (!ultimoPendente) return;

    const kmInicialAnterior = parseFloat(ultimoPendente.kmInicial) || 0;
    const kmRodados = kmInicialAtual - kmInicialAnterior;
    const litrosAbastecidosAnterior = parseFloat(ultimoPendente.litrosAbastecidos) || 0;

    ultimoPendente.kmFinal = kmInicialAtual;
    ultimoPendente.kmRodados = kmRodados;
    ultimoPendente.litrosGastos = (kmRodados * consumoPadrao) / 100;
    ultimoPendente.custoPorKm = kmRodados > 0 ? (parseFloat(ultimoPendente.valorAbastecimento) || 0) / kmRodados : 0;
    ultimoPendente.consumoMedio = (litrosAbastecidosAnterior > 0 && kmRodados > 0)
        ? (litrosAbastecidosAnterior / kmRodados) * 100
        : consumoPadrao;

    localStorage.setItem('registrosLogistica', JSON.stringify(registrosLogistica));
    notificarMudancaParaSync('autoCompletarKmFinalAnterior');

    const filtroAtual = document.getElementById('filtroMesLogistica')?.value || null;
    atualizarTabelaLogistica(filtroAtual);
}

function obterDadosTrechoAtualizados(registro, listaOrdenada = null) {
    const consumoPadrao = obterConsumoConfigurado();
    const registrosOrdenados = listaOrdenada || ordenarRegistrosLogisticaAsc(registrosLogistica);
    const idx = registrosOrdenados.findIndex(r => Number(r.id) === Number(registro.id));
    const proximo = idx >= 0
        ? registrosOrdenados.slice(idx + 1).find(r => (parseFloat(r.kmInicial) || 0) > 0)
        : null;

    const kmInicial = parseFloat(registro.kmInicial) || 0;
    const kmFinalOriginal = parseFloat(registro.kmFinal) || 0;
    const litrosAbastecidos = parseFloat(registro.litrosAbastecidos) || 0;
    // Regra principal: o KM inicial do próximo registro fecha o registro anterior.
    // Só usa KM final manual quando não existir próximo registro válido.
    const kmFinalConsiderado = proximo
        ? (parseFloat(proximo.kmInicial) || 0)
        : ((kmFinalOriginal > kmInicial) ? kmFinalOriginal : 0);

    const kmRodados = (kmInicial > 0 && kmFinalConsiderado > kmInicial) ? (kmFinalConsiderado - kmInicial) : 0;
    // Se não houver KM inicial válido, não calcular km rodado e usar apenas litros abastecidos
    const litrosGastos = kmRodados > 0
        ? ((consumoPadrao > 0) ? (kmRodados * consumoPadrao) / 100 : litrosAbastecidos)
        : litrosAbastecidos;
    const custoPorKm = kmRodados > 0 ? (parseFloat(registro.valorAbastecimento) || 0) / kmRodados : 0;
    const origemFinal = proximo
        ? 'próximo registro'
        : ((kmFinalOriginal > kmInicial) ? 'próprio registro' : 'pendente');

    return {
        kmInicial,
        kmFinalConsiderado,
        kmRodados,
        litrosGastos,
        custoPorKm,
        origemFinal,
        proximo
    };
}

function atualizarModoLitrosAbastecidos() {
    const usarManual = !!document.getElementById('usarLitrosManual')?.checked;
    const campoLitros = document.getElementById('litrosAbastecidos');
    if (!campoLitros) return;

    campoLitros.readOnly = !usarManual;
    campoLitros.title = usarManual
        ? 'Edição manual ativada'
        : 'Valor calculado automaticamente por Abastecimento/Preço por Litro';
}

function calcularLitrosAbastecidosAutomatico() {
    const usarManual = !!document.getElementById('usarLitrosManual')?.checked;
    if (usarManual) return;

    const valorAbastecimento = parseDecimalInput(document.getElementById('valorAbastecimento')?.value);
    const precoLitro = parseDecimalInput(document.getElementById('precoLitro')?.value);
    const campoLitros = document.getElementById('litrosAbastecidos');

    if (!campoLitros) return;

    if (valorAbastecimento > 0 && precoLitro > 0) {
        campoLitros.value = (valorAbastecimento / precoLitro).toFixed(2);
    } else {
        campoLitros.value = '';
    }
}

function calcularKMRodados() {
    const kmInicial = parseDecimalInput(document.getElementById('kmInicial').value);
    const kmFinal = parseDecimalInput(document.getElementById('kmFinal').value);
    if (kmFinal > kmInicial) {
        const kmRodados = kmFinal - kmInicial;
        document.getElementById('kmRodadosDia').value = `${formatarKm(kmRodados)} km`;
        calcularConsumo();
    } else if (kmInicial > 0) {
        document.getElementById('kmRodadosDia').value = 'Pendente (será fechado no próximo KM inicial)';
        calcularConsumo();
    } else {
        document.getElementById('kmRodadosDia').value = '';
        calcularConsumo();
    }
}

// Calcular consumo médio e litros gastos
document.getElementById('litrosAbastecidos')?.addEventListener('input', calcularConsumo);
document.getElementById('valorAbastecimento')?.addEventListener('input', function() {
    calcularLitrosAbastecidosAutomatico();
    calcularConsumo();
    salvarRegistroDiaAtual();
});
document.getElementById('precoLitro')?.addEventListener('input', function() {
    calcularLitrosAbastecidosAutomatico();
    calcularConsumo();
    salvarRegistroDiaAtual();
});
document.getElementById('usarLitrosManual')?.addEventListener('change', function() {
    atualizarModoLitrosAbastecidos();
    calcularLitrosAbastecidosAutomatico();
    calcularConsumo();
    salvarRegistroDiaAtual();
});

function calcularConsumo() {
    const CONSUMO_MEDIO_PADRAO = obterConsumoConfigurado(); // Usa configuração do usuário
    const kmInicial = parseDecimalInput(document.getElementById('kmInicial').value);
    const kmFinal = parseDecimalInput(document.getElementById('kmFinal').value);

    if (kmInicial > 0) {
        const dataAtual = document.getElementById('dataLogistica').value || getHojeISO();
        atualizarRegistroAnteriorPendente(kmInicial, dataAtual, logisticaEmEdicao);
    }
    const litrosAbastecidos = parseDecimalInput(document.getElementById('litrosAbastecidos').value);
    const modeloCarro = obterModeloVeiculoConfigurado();
    const sufixoModelo = modeloCarro ? ` • ${modeloCarro}` : '';
    
    if (CONSUMO_MEDIO_PADRAO <= 0) {
        document.getElementById('consumoMedio').value = 'Configure o consumo do carro (L/100km) para calcular.';
        return;
    }

    if (kmFinal > kmInicial) {
        const kmRodados = kmFinal - kmInicial;
        
        // Calcular litros gastos totais com base no consumo médio padrão
        const litrosGastos = (kmRodados * CONSUMO_MEDIO_PADRAO) / 100;
        
        // Se houve abastecimento, calcular consumo real
        if (litrosAbastecidos > 0) {
            const consumoRealPor100km = (litrosAbastecidos / kmRodados) * 100;
            document.getElementById('consumoMedio').value = `${litrosGastos.toFixed(2)}L consumidos (${consumoRealPor100km.toFixed(2)} L/100km${sufixoModelo})`;
        } else {
            // Mostrar apenas litros gastos estimados
            document.getElementById('consumoMedio').value = `${litrosGastos.toFixed(2)}L consumidos (${CONSUMO_MEDIO_PADRAO.toFixed(2)} L/100km${sufixoModelo})`;
        }
    } else {
        document.getElementById('consumoMedio').value = kmInicial > 0
            ? `Aguardando próximo KM inicial (${CONSUMO_MEDIO_PADRAO.toFixed(2)} L/100km${sufixoModelo})`
            : (litrosAbastecidos > 0 ? `${litrosAbastecidos.toFixed(2)}L abastecidos (sem KM inicial para calcular consumo)` : '');
    }
}

// Formulário de Logística
document.getElementById('formLogistica')?.addEventListener('submit', function(e) {
    e.preventDefault();
    const estavaEmEdicao = !!logisticaEmEdicao;
    const registroBase = logisticaEmEdicao
        ? (registrosLogistica.find(r => Number(r.id) === Number(logisticaEmEdicao)) || {})
        : {};
    
    const CONSUMO_MEDIO_PADRAO = obterConsumoConfigurado(); // Usa configuração do usuário

    if (!(CONSUMO_MEDIO_PADRAO > 0)) {
        alert('Defina o consumo do carro (L/100km) na configuração do veículo antes de registrar logística.');
        const campoConsumo = document.getElementById('consumoCarro');
        if (campoConsumo) campoConsumo.focus();
        return;
    }
    
    const kmInicial = parseDecimalInput(document.getElementById('kmInicial').value);
    // KM Final não é preenchido manualmente: fica pendente para novos registros
    // e preserva o valor já encadeado automaticamente quando estiver em edição.
    const kmFinal = logisticaEmEdicao ? (parseFloat(registroBase.kmFinal) || 0) : 0;
    
    const kmRodados = (kmFinal > kmInicial) ? (kmFinal - kmInicial) : 0;
    const valorAbastecimento = parseDecimalInput(document.getElementById('valorAbastecimento').value);
    const precoLitro = parseDecimalInput(document.getElementById('precoLitro').value);
    const usarLitrosManual = !!document.getElementById('usarLitrosManual').checked;
    const litrosAbastecidos = parseDecimalInput(document.getElementById('litrosAbastecidos').value);
    const litrosGastos = kmRodados > 0
        ? (kmRodados * CONSUMO_MEDIO_PADRAO) / 100
        : litrosAbastecidos;
    const consumoReal = (litrosAbastecidos > 0 && kmRodados > 0) ? (litrosAbastecidos / kmRodados) * 100 : CONSUMO_MEDIO_PADRAO;
    const custoPorKm = kmRodados > 0 ? valorAbastecimento / kmRodados : 0;
    
    const registro = {
        ...registroBase,
        id: logisticaEmEdicao || Date.now(),
        data: document.getElementById('dataLogistica').value || getHojeISO(),
        horaInicio: '-',
        horaFim: '-',
        kmInicial: kmInicial,
        kmFinal: kmFinal,
        kmRodados: kmRodados,
        valorAbastecimento: valorAbastecimento,
        precoLitro: precoLitro,
        usarLitrosManual: usarLitrosManual,
        litrosOrigem: litrosAbastecidos > 0 ? (usarLitrosManual ? 'manual' : 'automatico') : '-',
        litrosAbastecidos: litrosAbastecidos,
        litrosGastos: litrosGastos,
        consumoMedio: consumoReal,
        custoPorKm: custoPorKm,
        observacoes: document.getElementById('observacoesLogistica').value || ''
    };

    if (precoLitro > 0) {
        localStorage.setItem('precoLitroPadrao', String(precoLitro));
    }
    
    console.log('Salvando registro de logística:', registro);

    const dataAtual = registro.data || getHojeISO();
    if (kmInicial > 0) {
        // Primeiro fecha o registro anterior; só depois salva o atual.
        atualizarRegistroAnteriorPendente(kmInicial, dataAtual, registro.id);
    }

    if (logisticaEmEdicao) {
        const idxEdicao = registrosLogistica.findIndex(r => Number(r.id) === Number(logisticaEmEdicao));
        if (idxEdicao >= 0) {
            registrosLogistica[idxEdicao] = registro;
        }
    } else {
        registrosLogistica.push(registro);
    }

    localStorage.setItem('registrosLogistica', JSON.stringify(registrosLogistica));
    notificarMudancaParaSync('registrosLogistica');
    
    console.log('Total de registros:', registrosLogistica.length);
    
    // Limpar registro do dia atual após salvar
    registroDiaAtual = null;
    localStorage.removeItem('registroDiaAtual');
    logisticaEmEdicao = null;
    
    atualizarTabelaLogistica(obterMesFiltroLogisticaAtual());
    limparFormularioLogistica();
    
    alert(estavaEmEdicao ? 'Registro atualizado com sucesso!' : 'Registro de logística salvo com sucesso!');
});

function limparFormularioLogistica() {
    document.getElementById('formLogistica').reset();
    document.getElementById('kmRodadosDia').value = '';
    document.getElementById('consumoMedio').value = '';
    document.getElementById('usarLitrosManual').checked = false;
    atualizarModoLitrosAbastecidos();
    logisticaEmEdicao = null;

    const btnSalvar = document.getElementById('btnSalvarLogistica');
    if (btnSalvar) btnSalvar.textContent = 'Registrar Jornada';
    const btnCancelar = document.getElementById('btnCancelarEdicaoLogistica');
    if (btnCancelar) btnCancelar.style.display = 'none';
    
    // Reinicializar com data e hora atuais
    inicializarLogisticaDiaria();
}

function atualizarTabelaLogistica(filtrarMes = null) {
    const tbody = document.getElementById('corpoTabelaLogistica');
    if (!tbody) {
        console.error('Tabela de logística não encontrada!');
        return;
    }
    
    console.log('Atualizando tabela. Total de registros:', registrosLogistica.length);
    
    tbody.innerHTML = '';
    
    let registrosFiltrados = registrosLogistica;
    
    if (filtrarMes) {
        registrosFiltrados = registrosLogistica.filter(reg => {
            return reg.data.substring(0, 7) === filtrarMes;
        });
    }

    atualizarResumoRapidoLogistica(registrosFiltrados);
    
    console.log('Registros filtrados:', registrosFiltrados.length);
    
    if (registrosFiltrados.length === 0) {
        tbody.innerHTML = '<tr class="empty-state"><td colspan="8">Nenhum registro de logística encontrado</td></tr>';
        return;
    }

    const ordenadosAsc = ordenarRegistrosLogisticaAsc(registrosFiltrados);
    const todosOrdenadosAsc = ordenarRegistrosLogisticaAsc(registrosLogistica);
    [...ordenadosAsc].reverse().forEach(reg => {
        const tr = document.createElement('tr');
        const dataFormatada = new Date(reg.data + 'T00:00:00').toLocaleDateString('pt-BR');
        const trecho = obterDadosTrechoAtualizados(reg, todosOrdenadosAsc);
        const precoLitro = parseFloat(reg.precoLitro) || 0;
        const litrosOrigem = reg.litrosOrigem || '-';
        const kmFinalTexto = trecho.kmFinalConsiderado > 0
            ? formatarKm(trecho.kmFinalConsiderado)
            : 'Pendente';
        
        tr.innerHTML = `
            <td>${dataFormatada}</td>
            <td>${formatarKm(trecho.kmInicial)}</td>
            <td>${kmFinalTexto}${trecho.origemFinal === 'próximo registro' ? '<br><small>auto</small>' : ''}</td>
            <td><strong>${formatarKm(trecho.kmRodados)} km</strong></td>
            <td><strong style='color:#27ae60;'>${reg.valorAbastecimento > 0 ? '€ ' + reg.valorAbastecimento.toFixed(2) : '-'}</strong>${precoLitro > 0 ? `<br><small>€ ${precoLitro.toFixed(3)}/L</small>` : ''}</td>
            <td>${reg.litrosAbastecidos > 0 ? reg.litrosAbastecidos.toFixed(2) + 'L' : '-'}${reg.litrosAbastecidos > 0 ? `<br><small>${litrosOrigem}</small>` : ''}</td>
            <td>${trecho.litrosGastos.toFixed(2)}L${trecho.custoPorKm > 0 ? `<br><small>€ ${trecho.custoPorKm.toFixed(3)}/km</small>` : ''}</td>
            <td>
                <button class="btn-small" onclick="editarLogistica(${reg.id})" title="Editar registro" style="margin-right:6px;">✏️</button>
                <button class="btn-small" onclick="visualizarLogistica(${reg.id})" title="Visualizar registro" style="margin-right:6px;">👁️</button>
                <button class="btn-delete" onclick="deletarLogistica(${reg.id})">🗑️</button>
            </td>
        `;
        
        tbody.appendChild(tr);
    });
}

function editarLogistica(id) {
    const reg = registrosLogistica.find(r => Number(r.id) === Number(id));
    if (!reg) {
        alert('Registro não encontrado para edição.');
        return;
    }

    logisticaEmEdicao = reg.id;
    document.getElementById('dataLogistica').value = reg.data || '';
    document.getElementById('kmInicial').value = (parseFloat(reg.kmInicial) || 0) > 0 ? parseFloat(reg.kmInicial) : '';
    document.getElementById('kmFinal').value = (parseFloat(reg.kmFinal) || 0) > 0 ? parseFloat(reg.kmFinal) : '';
    document.getElementById('valorAbastecimento').value = (parseFloat(reg.valorAbastecimento) || 0) > 0 ? parseFloat(reg.valorAbastecimento) : '';
    document.getElementById('precoLitro').value = (parseFloat(reg.precoLitro) || 0) > 0 ? parseFloat(reg.precoLitro) : '';
    document.getElementById('usarLitrosManual').checked = !!reg.usarLitrosManual;
    document.getElementById('litrosAbastecidos').value = (parseFloat(reg.litrosAbastecidos) || 0) > 0 ? parseFloat(reg.litrosAbastecidos) : '';
    document.getElementById('observacoesLogistica').value = reg.observacoes || '';

    atualizarModoLitrosAbastecidos();
    calcularKMRodados();
    calcularConsumo();

    const btnSalvar = document.getElementById('btnSalvarLogistica');
    if (btnSalvar) btnSalvar.textContent = 'Atualizar Registro';
    const btnCancelar = document.getElementById('btnCancelarEdicaoLogistica');
    if (btnCancelar) btnCancelar.style.display = 'inline-block';
}

function cancelarEdicaoLogistica() {
    limparFormularioLogistica();
    fecharVisualizacaoLogistica();
}

function visualizarLogistica(id) {
    const registro = registrosLogistica.find(r => Number(r.id) === Number(id));
    if (!registro) {
        alert('Registro não encontrado.');
        return;
    }

    const todosOrdenados = ordenarRegistrosLogisticaAsc(registrosLogistica);
    const idx = todosOrdenados.findIndex(r => Number(r.id) === Number(id));
    const proximo = idx >= 0
        ? todosOrdenados.slice(idx + 1).find(r => (parseFloat(r.kmInicial) || 0) > 0)
        : null;

    const kmInicial = parseFloat(registro.kmInicial) || 0;
    const trecho = obterDadosTrechoAtualizados(registro, todosOrdenados);

    const origemFinal = trecho.origemFinal === 'próprio registro'
        ? 'Informado no próprio registro'
        : (trecho.proximo
            ? `Auto-completado pelo KM inicial do próximo registro (${new Date(trecho.proximo.data + 'T00:00:00').toLocaleDateString('pt-BR')})`
            : 'Pendente (aguardando próximo registro)');

    const painel = document.getElementById('painelVisualizacaoLogistica');
    if (!painel) return;

    const setText = (idEl, texto) => {
        const el = document.getElementById(idEl);
        if (el) el.textContent = texto;
    };

    setText('visLogData', new Date(registro.data + 'T00:00:00').toLocaleDateString('pt-BR'));
    setText('visLogKmInicial', `${formatarKm(trecho.kmInicial)} km`);
    setText('visLogKmFinal', trecho.kmFinalConsiderado > 0 ? `${formatarKm(trecho.kmFinalConsiderado)} km` : '-');
    setText('visLogOrigemFinal', origemFinal);
    setText('visLogKmRodados', `${formatarKm(trecho.kmRodados)} km`);
    setText('visLogLitrosTrecho', `${trecho.litrosGastos.toFixed(2)} L`);
    setText('visLogCustoTrecho', trecho.custoPorKm > 0 ? `€ ${trecho.custoPorKm.toFixed(3)}` : '-');

    painel.style.display = 'block';
}

function fecharVisualizacaoLogistica() {
    const painel = document.getElementById('painelVisualizacaoLogistica');
    if (painel) painel.style.display = 'none';
}

function validarConsistenciaLitros(totalLitrosConsumidos, totalLitrosAbastecidos, totalKM, totalRegistros) {
    const totalCons = parseFloat(totalLitrosConsumidos) || 0;
    const totalAbast = parseFloat(totalLitrosAbastecidos) || 0;
    const km = parseFloat(totalKM) || 0;
    const consumoConfig = parseFloat(obterConsumoConfigurado()) || 0;
    const litrosNecessarios = (km > 0 && consumoConfig > 0) ? ((km * consumoConfig) / 100) : 0;

    if (totalRegistros <= 0) {
        return { temErro: false, mensagem: '' };
    }

    if (km > 0 && litrosNecessarios > 0 && totalAbast > 0) {
        const diferenca = Math.abs(totalAbast - litrosNecessarios);
        const margem = litrosNecessarios * 0.35; // 35% de tolerância
        if (diferenca > margem) {
            return {
                temErro: true,
                mensagem: `⚠️ Para consumo configurado de ${consumoConfig.toFixed(2)} L/100km e ${formatarKm(km)} km, seriam necessários ~${litrosNecessarios.toFixed(2)} L, mas foram abastecidos ${totalAbast.toFixed(2)} L.`
            };
        }
    }

    if (totalAbast > 0 && totalCons > 0) {
        const razao = totalCons / totalAbast;
        if (razao > 3 || razao < 0.25) {
            return {
                temErro: true,
                mensagem: `⚠️ Erro na soma dos litros consumidos: estimado ${totalCons.toFixed(2)} L não bate com abastecido ${totalAbast.toFixed(2)} L. Verifique os KM iniciais entre registros e abastecimentos.`
            };
        }
    }

    if (totalAbast > 0 && totalCons <= 0) {
        return {
            temErro: true,
            mensagem: '⚠️ Erro na soma dos litros consumidos: há abastecimento informado, mas consumo calculado é zero. Verifique encadeamento dos KM iniciais.'
        };
    }

    if (km > 0 && totalCons <= 0) {
        return {
            temErro: true,
            mensagem: '⚠️ Erro na soma dos litros consumidos: há KM rodados sem consumo válido calculado.'
        };
    }

    return { temErro: false, mensagem: '' };
}

function atualizarAlertaResumoLogistica(mensagem, temErro) {
    const box = document.getElementById('resumoRapidoLogistica');
    if (!box) return;

    let alerta = document.getElementById('resumoLogAlerta');
    if (!alerta) {
        alerta = document.createElement('div');
        alerta.id = 'resumoLogAlerta';
        alerta.style.marginTop = '10px';
        alerta.style.fontSize = '12px';
        alerta.style.fontWeight = '600';
        box.appendChild(alerta);
    }

    if (temErro) {
        alerta.style.display = 'block';
        alerta.style.color = '#c0392b';
        alerta.textContent = mensagem;
    } else {
        alerta.style.display = 'none';
        alerta.textContent = '';
    }
}

function atualizarResumoRapidoLogistica(registrosFiltrados = []) {
    const totalRegistros = registrosFiltrados.length;
    const todosOrdenadosAsc = ordenarRegistrosLogisticaAsc(registrosLogistica);
    const totalKM = registrosFiltrados.reduce((sum, reg) => sum + obterDadosTrechoAtualizados(reg, todosOrdenadosAsc).kmRodados, 0);
    const totalAbastecimento = registrosFiltrados.reduce((sum, reg) => sum + (parseFloat(reg.valorAbastecimento) || 0), 0);
    const totalLitrosAbastecidos = registrosFiltrados.reduce((sum, reg) => sum + (parseFloat(reg.litrosAbastecidos) || 0), 0);
    const totalLitrosGastos = registrosFiltrados.reduce((sum, reg) => sum + obterDadosTrechoAtualizados(reg, todosOrdenadosAsc).litrosGastos, 0);

    const custoPorKm = totalKM > 0 ? totalAbastecimento / totalKM : 0;

    const elReg = document.getElementById('resumoLogRegistros');
    const elKm = document.getElementById('resumoLogKm');
    const elAbs = document.getElementById('resumoLogAbastecimento');
    const elLab = document.getElementById('resumoLogLitrosAbastecidos');
    const elLco = document.getElementById('resumoLogLitrosConsumidos');
    const elCkm = document.getElementById('resumoLogCustoKm');
    const consistencia = validarConsistenciaLitros(totalLitrosGastos, totalLitrosAbastecidos, totalKM, totalRegistros);

    if (elReg) elReg.textContent = String(totalRegistros);
    if (elKm) elKm.textContent = `${formatarKm(totalKM)} km`;
    if (elAbs) elAbs.textContent = `€ ${totalAbastecimento.toFixed(2)}`;
    if (elLab) elLab.textContent = `${totalLitrosAbastecidos.toFixed(2)} L`;
    if (elLco) elLco.textContent = consistencia.temErro ? 'ERRO DE SOMA' : `${totalLitrosGastos.toFixed(2)} L`;
    if (elCkm) elCkm.textContent = consistencia.temErro ? 'Verificar dados' : `€ ${custoPorKm.toFixed(3)}`;

    atualizarAlertaResumoLogistica(consistencia.mensagem, consistencia.temErro);
}

function deletarLogistica(id) {
    if (confirm('Deseja realmente excluir este registro de logística?')) {
        registrosLogistica = registrosLogistica.filter(reg => reg.id !== id);
        localStorage.setItem('registrosLogistica', JSON.stringify(registrosLogistica));
        notificarMudancaParaSync('deletarLogistica');
        atualizarTabelaLogistica(obterMesFiltroLogisticaAtual());
    }
}

function filtrarLogisticaPorMes() {
    const mes = document.getElementById('filtroMesLogistica').value;
    if (mes) {
        atualizarTabelaLogistica(mes);
    } else {
        atualizarTabelaLogistica();
    }
}

function gerarPDFLogistica() {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    
    const mesAtual = document.getElementById('filtroMesLogistica').value || 
                     `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;
    
    const registrosMes = registrosLogistica.filter(reg => {
        return reg.data.substring(0, 7) === mesAtual;
    });
    
    // Cabeçalho
    doc.setFontSize(18);
    doc.text('Relatório de Logística Diária', 14, 20);
    doc.setFontSize(11);
    doc.text(`Período: ${new Date(mesAtual + '-01').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })}`, 14, 28);
    
    // Tabela
    const registrosMesOrdenados = ordenarRegistrosLogisticaAsc(registrosMes);
    const todosOrdenadosAsc = ordenarRegistrosLogisticaAsc(registrosLogistica);
    const tableData = registrosMesOrdenados.map(reg => {
        const trecho = obterDadosTrechoAtualizados(reg, todosOrdenadosAsc);
        const precoLitro = parseFloat(reg.precoLitro) || 0;
        return [
            new Date(reg.data + 'T00:00:00').toLocaleDateString('pt-BR'),
            formatarKm(trecho.kmInicial),
            trecho.kmFinalConsiderado > 0 ? formatarKm(trecho.kmFinalConsiderado) : 'Pendente',
            formatarKm(trecho.kmRodados) + ' km',
            reg.valorAbastecimento > 0 ? '€ ' + reg.valorAbastecimento.toFixed(2) : '-',
            precoLitro > 0 ? '€ ' + precoLitro.toFixed(3) : '-',
            reg.litrosAbastecidos > 0 ? reg.litrosAbastecidos.toFixed(2) + 'L' : '-',
            (reg.litrosOrigem || '-'),
            trecho.litrosGastos.toFixed(2) + 'L',
            trecho.custoPorKm > 0 ? '€ ' + trecho.custoPorKm.toFixed(3) : '-'
        ];
    });
    
    doc.autoTable({
        startY: 35,
    head: [['Data', 'KM Ini', 'KM Fim', 'KM Rodados', 'Abastec.', '€/L', 'L.Abast.', 'Origem L', 'L.Consumidos', 'Custo/KM']],
        body: tableData,
        theme: 'striped',
        headStyles: { fillColor: [102, 126, 234] },
        styles: { fontSize: 8 }
    });
    
    // Resumo
    const totalKM = registrosMesOrdenados.reduce((sum, reg) => sum + obterDadosTrechoAtualizados(reg, todosOrdenadosAsc).kmRodados, 0);
    const totalAbastecimento = registrosMes.reduce((sum, reg) => sum + reg.valorAbastecimento, 0);
    const totalLitrosAbastecidos = registrosMes.reduce((sum, reg) => sum + reg.litrosAbastecidos, 0);
    const totalLitrosGastos = registrosMesOrdenados.reduce((sum, reg) => sum + obterDadosTrechoAtualizados(reg, todosOrdenadosAsc).litrosGastos, 0);
    const consistencia = validarConsistenciaLitros(totalLitrosGastos, totalLitrosAbastecidos, totalKM, registrosMes.length);
    const totalCustoPorKm = totalKM > 0 ? totalAbastecimento / totalKM : 0;
    const consumoMedio = (!consistencia.temErro && totalLitrosGastos > 0 && totalKM > 0)
        ? (totalLitrosGastos / totalKM) * 100
        : obterConsumoConfigurado();
    const modeloCarro = obterModeloVeiculoConfigurado();
    
    const finalY = doc.lastAutoTable.finalY + 10;
    doc.setFontSize(12);
    doc.text(`Total de Registros: ${registrosMes.length}`, 14, finalY);
    doc.text(`Total KM Rodados: ${formatarKm(totalKM)} km`, 14, finalY + 7);
    doc.setFontSize(12);
    doc.setFont(undefined, 'normal');
    if (consistencia.temErro) {
        doc.text('Total Litros Consumidos: ERRO DE CONSISTÊNCIA', 14, finalY + 14);
    } else {
        doc.text(`Total Litros Consumidos: ${totalLitrosGastos.toFixed(2)} L`, 14, finalY + 14);
    }
    doc.setFontSize(12);
    doc.setFont(undefined, 'normal');
    doc.text(`Total Litros Abastecidos: ${totalLitrosAbastecidos.toFixed(2)} L`, 14, finalY + 21);
    doc.setFontSize(14);
    doc.setFont(undefined, 'bold');
    doc.text(`Total Abastecimento: € ${totalAbastecimento.toFixed(2)}`, 14, finalY + 31);
    doc.setFontSize(11);
    doc.setFont(undefined, 'normal');
    if (consistencia.temErro) {
        doc.text('Custo médio por KM: Verificar dados', 14, finalY + 38);
        doc.text(consistencia.mensagem, 14, finalY + 45);
    } else {
        doc.text(`Custo médio por KM: € ${totalCustoPorKm.toFixed(3)}`, 14, finalY + 38);
        doc.text(`Consumo médio: ${consumoMedio.toFixed(2)} L/100km${modeloCarro ? ' • ' + modeloCarro : ''}`, 14, finalY + 45);
    }
    
    doc.save(`logistica-${mesAtual}.pdf`);
}

// Gerar PDF apenas do dia selecionado em Logística Diária
function gerarPDFLogisticaDia() {
    const { jsPDF } = window.jspdf;
    const dataSelecionada = document.getElementById('dataLogistica').value;
    
    if (!dataSelecionada) {
        alert('Selecione a data da logística.');
        return;
    }
    
    const registrosDia = registrosLogistica.filter(reg => reg.data === dataSelecionada);
    if (registrosDia.length === 0) {
        alert('Nenhum registro encontrado para a data selecionada.');
        return;
    }
    
    const doc = new jsPDF();
    const dataBR = new Date(dataSelecionada + 'T00:00:00').toLocaleDateString('pt-BR');
    
    // Cabeçalho
    doc.setFontSize(18);
    doc.text('Logística Diária - Relatório do Dia', 14, 20);
    doc.setFontSize(12);
    doc.text(`Data: ${dataBR}`, 14, 28);
    
    // Tabela (pode haver mais de um registro no mesmo dia)
    const registrosDiaOrdenados = ordenarRegistrosLogisticaAsc(registrosDia);
    const todosOrdenadosAsc = ordenarRegistrosLogisticaAsc(registrosLogistica);
    const tableData = registrosDiaOrdenados.map(reg => {
        const trecho = obterDadosTrechoAtualizados(reg, todosOrdenadosAsc);
        const precoLitro = parseFloat(reg.precoLitro) || 0;
        return [
            formatarKm(trecho.kmInicial),
            trecho.kmFinalConsiderado > 0 ? formatarKm(trecho.kmFinalConsiderado) : 'Pendente',
            formatarKm(trecho.kmRodados) + ' km',
            reg.valorAbastecimento > 0 ? '€ ' + reg.valorAbastecimento.toFixed(2) : '-',
            precoLitro > 0 ? '€ ' + precoLitro.toFixed(3) : '-',
            reg.litrosAbastecidos > 0 ? reg.litrosAbastecidos.toFixed(2) + 'L' : '-',
            (reg.litrosOrigem || '-'),
            trecho.litrosGastos.toFixed(2) + 'L',
            trecho.custoPorKm > 0 ? '€ ' + trecho.custoPorKm.toFixed(3) : '-'
        ];
    });
    
    doc.autoTable({
        startY: 35,
    head: [['KM Ini', 'KM Fim', 'KM Rodados', 'Abastec.', '€/L', 'L.Abast.', 'Origem L', 'L.Consumidos', 'Custo/KM']],
        body: tableData,
        theme: 'striped',
        headStyles: { fillColor: [102, 126, 234] },
        styles: { fontSize: 8 }
    });
    
    // Resumo
    const totalKM = registrosDiaOrdenados.reduce((sum, reg) => sum + obterDadosTrechoAtualizados(reg, todosOrdenadosAsc).kmRodados, 0);
    const totalAbastecimento = registrosDia.reduce((sum, reg) => sum + reg.valorAbastecimento, 0);
    const totalLitrosAbastecidos = registrosDia.reduce((sum, reg) => sum + reg.litrosAbastecidos, 0);
    const totalLitrosGastos = registrosDiaOrdenados.reduce((sum, reg) => sum + obterDadosTrechoAtualizados(reg, todosOrdenadosAsc).litrosGastos, 0);
    const consistencia = validarConsistenciaLitros(totalLitrosGastos, totalLitrosAbastecidos, totalKM, registrosDia.length);
    const totalCustoPorKm = totalKM > 0 ? totalAbastecimento / totalKM : 0;
    const consumoMedio = (!consistencia.temErro && totalLitrosGastos > 0 && totalKM > 0)
        ? (totalLitrosGastos / totalKM) * 100
        : obterConsumoConfigurado();
    const modeloCarro = obterModeloVeiculoConfigurado();
    
    const finalY = doc.lastAutoTable.finalY + 10;
    doc.setFontSize(12);
    doc.text(`Registros no dia: ${registrosDia.length}`, 14, finalY);
    doc.text(`KM Rodados: ${formatarKm(totalKM)} km`, 14, finalY + 7);
    doc.text(`Abastecimento: € ${totalAbastecimento.toFixed(2)}`, 14, finalY + 14);
    doc.text(`Litros Abastecidos: ${totalLitrosAbastecidos.toFixed(2)} L`, 14, finalY + 21);
    doc.setFontSize(14);
    doc.setFont(undefined, 'bold');
    if (consistencia.temErro) {
        doc.text('Litros Consumidos: ERRO DE CONSISTÊNCIA', 14, finalY + 31);
    } else {
        doc.text(`Litros Consumidos: ${totalLitrosGastos.toFixed(2)} L`, 14, finalY + 31);
    }
    doc.setFontSize(11);
    doc.setFont(undefined, 'normal');
    if (consistencia.temErro) {
        doc.text('Custo médio por KM: Verificar dados', 14, finalY + 38);
        doc.text(consistencia.mensagem, 14, finalY + 45);
    } else {
        doc.text(`Custo médio por KM: € ${totalCustoPorKm.toFixed(3)}`, 14, finalY + 38);
        doc.text(`Consumo médio: ${consumoMedio.toFixed(2)} L/100km${modeloCarro ? ' • ' + modeloCarro : ''}`, 14, finalY + 45);
    }
    
    doc.save(`logistica-${dataSelecionada}.pdf`);
}

// ==================== SCANNER DE CÓDIGO DE BARRAS ====================

let codeReader = null;
let videoStream = null;
let scannerAtivo = false;
let camerasDisponiveis = [];
let cameraAtualIndex = 0;
let usarCameraTraseiraPadrao = true;

let scannerCallback = null;

function abrirScanner(callback) {
    scannerCallback = typeof callback === 'function' ? callback : null;
    const modal = document.getElementById('scannerModal');
    const video = document.getElementById('video');
    const resultado = document.getElementById('resultado');

    // Segurança: se a biblioteca do scanner não carregou (CDN bloqueado/offline),
    // não abrir o modal em tela cheia — apenas avisar e sair.
    if (typeof ZXing === 'undefined') {
        alert('Não foi possível carregar o leitor de código de barras (sem internet ou bloqueado).\nVocê ainda pode digitar o código manualmente no campo.');
        return;
    }

    modal.classList.add('active');
    resultado.textContent = 'Iniciando câmera...';
    resultado.style.color = '#333';
    scannerAtivo = true;

    try {
        // Inicializar o scanner ZXing
        if (!codeReader) {
            codeReader = new ZXing.BrowserMultiFormatReader();
        }
    } catch (err) {
        console.error('Erro ao inicializar o leitor de código:', err);
        resultado.textContent = '❌ Erro ao iniciar o leitor de código.';
        resultado.style.color = '#e74c3c';
        scannerAtivo = false;
        // Fechar automaticamente para não travar a tela
        setTimeout(fecharScanner, 1200);
        return;
    }

    // Listar câmeras disponíveis
    codeReader.listVideoInputDevices()
        .then(videoInputDevices => {
            camerasDisponiveis = videoInputDevices;
            console.log('Câmeras encontradas:', camerasDisponiveis.length);
            
            if (camerasDisponiveis.length === 0) {
                throw new Error('Nenhuma câmera encontrada');
            }
            
            // Selecionar câmera traseira preferencialmente na primeira vez
            if (cameraAtualIndex === 0 && camerasDisponiveis.length > 1) {
                const backCameraIndex = camerasDisponiveis.findIndex(device => 
                    /back|rear|environment/i.test(device.label)
                );
                if (backCameraIndex !== -1) {
                    cameraAtualIndex = backCameraIndex;
                }
            }
            
            iniciarScanner();
        })
        .catch(err => {
            console.error('Erro ao acessar câmera:', err);
            resultado.textContent = '❌ Erro ao acessar câmera. Verifique as permissões.';
            resultado.style.color = '#e74c3c';
            scannerAtivo = false;
            // Fechar automaticamente após mostrar o erro, para não travar a tela
            setTimeout(fecharScanner, 2000);
        });
}

function iniciarScanner() {
    const resultado = document.getElementById('resultado');
    const selectedDeviceId = camerasDisponiveis[cameraAtualIndex].deviceId;
    
    resultado.textContent = 'Aponte para o código de barras...';
    resultado.style.color = '#667eea';
    
    // Configurar hints para melhor detecção
    const hints = new Map();
    hints.set(ZXing.DecodeHintType.TRY_HARDER, true);
    hints.set(ZXing.DecodeHintType.POSSIBLE_FORMATS, [
        ZXing.BarcodeFormat.EAN_13,
        ZXing.BarcodeFormat.EAN_8,
        ZXing.BarcodeFormat.CODE_128,
        ZXing.BarcodeFormat.CODE_39,
        ZXing.BarcodeFormat.UPC_A,
        ZXing.BarcodeFormat.UPC_E,
        ZXing.BarcodeFormat.QR_CODE
    ]);
    
    codeReader.hints = hints;
    
    // Iniciar decodificação contínua com a câmera selecionada
    try {
        const alvo = usarCameraTraseiraPadrao
            ? { video: { facingMode: { ideal: 'environment' } } }
            : { video: { deviceId: { exact: selectedDeviceId } } };
        codeReader.decodeFromConstraints(alvo, 'video', (result, err) => {
        if (result && scannerAtivo) {
            // Código detectado!
            const codigoDetectado = result.text;
            console.log('Código detectado:', codigoDetectado);
            
            // Tocar som de beep
            tocarSomBeep();
            
            scannerAtivo = false; // evita leituras repetidas enquanto o modal fecha
            scannerAtivo = false; // evita leituras repetidas enquanto o modal fecha
            if (scannerCallback) scannerCallback(codigoDetectado);
            else atualizarMACScanner(codigoDetectado);
            resultado.textContent = `✅ Código: ${codigoDetectado}`;
            resultado.textContent = `✅ Código: ${codigoDetectado}`;
            resultado.style.color = '#27ae60';
            
            // Vibrar se disponível (feedback tátil)
            if (navigator.vibrate) {
                navigator.vibrate(200);
            }
            
            // Fechar após 1.5 segundos
            setTimeout(() => {
                fecharScanner();
            }, 1500);
        }
        
        if (err && !(err instanceof ZXing.NotFoundException)) {
            console.warn('Erro no scanner:', err);
        }
    });
    } catch (err) {
        console.error('Erro ao iniciar decodificação da câmera:', err);
        resultado.textContent = '❌ Erro ao iniciar a câmera.';
        resultado.style.color = '#e74c3c';
        scannerAtivo = false;
        setTimeout(fecharScanner, 1200);
    }
}

function trocarCamera() {
    if (camerasDisponiveis.length <= 1) {
        alert('Apenas uma câmera disponível.');
        return;
    }
    
    // Parar scanner atual
    if (codeReader) {
        codeReader.reset();
    }
    
    // Trocar para próxima câmera (passa a usar seleção manual por deviceId)
    usarCameraTraseiraPadrao = false;
    cameraAtualIndex = (cameraAtualIndex + 1) % camerasDisponiveis.length;
    
    const resultado = document.getElementById('resultado');
    const cameraLabel = camerasDisponiveis[cameraAtualIndex].label || `Câmera ${cameraAtualIndex + 1}`;
    resultado.textContent = `Trocando para: ${cameraLabel}...`;
    resultado.style.color = '#667eea';
    
    // Reiniciar scanner com nova câmera
    setTimeout(() => {
        iniciarScanner();
    }, 300);
}

function fecharScanner() {
    const modal = document.getElementById('scannerModal');
    scannerAtivo = false;
    usarCameraTraseiraPadrao = true;
    
    // Resetar para câmera traseira na próxima vez
    // Procurar índice da câmera traseira
    if (camerasDisponiveis.length > 1) {
        const backCameraIndex = camerasDisponiveis.findIndex(device => 
            /back|rear|environment/i.test(device.label)
        );
        cameraAtualIndex = backCameraIndex !== -1 ? backCameraIndex : 0;
    } else {
        cameraAtualIndex = 0;
    }
    
    // Parar scanner ZXing
    if (codeReader) {
        codeReader.reset();
    }
    
    modal.classList.remove('active');
}

// Função para fechar scanner ao clicar fora do conteúdo
function fecharScannerSeClicarFora(event) {
    if (event.target.id === 'scannerModal') {
        fecharScanner();
    }
}

// ==================== AJUDA (MODAL) ====================
function abrirAjuda() {
    const modal = document.getElementById('ajudaModal');
    if (modal) modal.classList.add('active');
}
function fecharAjuda() {
    const modal = document.getElementById('ajudaModal');
    if (modal) modal.classList.remove('active');
}

// Rede de segurança: tecla Esc sempre fecha qualquer modal em tela cheia
// que porventura tenha ficado "preso" (ex.: erro ao abrir a câmera do scanner).
document.addEventListener('keydown', function(e) {
    if (e.key !== 'Escape') return;
    document.querySelectorAll('.scanner-modal.active').forEach(modal => {
        if (modal.id === 'scannerModal') {
            fecharScanner();
        } else {
            modal.classList.remove('active');
        }
    });
});

// ==================== INSTALAÇÃO PWA ====================
let deferredPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    const btn = document.getElementById('btnInstallApp');
    if (btn) btn.style.display = 'inline-block';
});

function instalarApp() {
    if (!deferredPrompt) {
        alert('Instalação não suportada neste momento.');
        return;
        }
    deferredPrompt.prompt();
    deferredPrompt.userChoice.then((choice) => {
        if (choice.outcome === 'accepted') {
            console.log('Usuário aceitou instalar');
        } else {
            console.log('Usuário cancelou instalação');
        }
        deferredPrompt = null;
        const btn = document.getElementById('btnInstallApp');
        if (btn) btn.style.display = 'none';
    });
}

// Mostrar dica de instalação para iOS (Safari) quando não estiver standalone
document.addEventListener('DOMContentLoaded', function() {
    try {
        const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
        const isStandalone = window.navigator.standalone === true; // Safari iOS
        const dismissed = localStorage.getItem('iosA2HSBannerDismissed') === '1';
        if (isIOS && !isStandalone && !dismissed) {
            const banner = document.getElementById('iosA2HSBanner');
            if (banner) banner.style.display = 'block';
        }
    } catch {}
});

function fecharBannerIOS() {
    const banner = document.getElementById('iosA2HSBanner');
    if (banner) banner.style.display = 'none';
    localStorage.setItem('iosA2HSBannerDismissed', '1');
}

// ==================== SWIPE ENTRE ABAS ====================
// === Acompanhamento / Análise de OTs (inserido) ===
function parseSelectedDiasSemana() {
    const sel = document.getElementById('acomp-dias-semana');
    if (!sel) return null;
    const opts = Array.from(sel.options).filter(o => o.selected).map(o => Number(o.value));
    return opts.length === 0 ? null : opts; // null means todos os dias
}

function filtrarOTsPorPeriodoEDias(ots, inicioISO, fimISO, diasSemana) {
    const inicio = inicioISO ? new Date(inicioISO + 'T00:00:00') : null;
    const fim = fimISO ? new Date(fimISO + 'T23:59:59') : null;
    return (ots || []).filter(ot => {
        const otDate = new Date(getDataISO(ot.data) + 'T12:00:00');
        if (inicio && otDate < inicio) return false;
        if (fim && otDate > fim) return false;
        if (Array.isArray(diasSemana) && diasSemana.length > 0) {
            const d = otDate.getDay();
            if (!diasSemana.includes(d)) return false;
        }
        return true;
    });
}

function calcularMetricasOTs(ots) {
    const totalOTs = ots.length;
    const totalValor = ots.reduce((s, ot) => s + (parseFloat(ot.valorServico) || 0), 0);
    const totalBonusForaHora = ots.reduce((s, ot) => s + (parseFloat(ot.bonusForaHoraAplicado) || 0), 0);
    const totalPremiosSaida = ots.reduce((s, ot) => s + ((parseFloat(ot.premioSabadoAplicado) || 0) + (parseFloat(ot.premioDomingoAplicado) || 0) + (parseFloat(ot.premioFestivoAplicado) || 0)), 0);
    return { totalOTs, totalValor, totalBonusForaHora, totalPremiosSaida };
}

function obterDiasDoPeriodo(inicioISO, fimISO) {
    const arr = [];
    const inicio = new Date(inicioISO + 'T00:00:00');
    const fim = new Date(fimISO + 'T00:00:00');
    for (let d = new Date(inicio); d <= fim; d.setDate(d.getDate() + 1)) {
        arr.push(new Date(d));
    }
    return arr;
}

function getCheckboxWeekdays() {
    const container = document.getElementById('acomp-week-checkboxes');
    if (!container) return null;
    const inputs = container.querySelectorAll('input[type="checkbox"]');
    const vals = Array.from(inputs).filter(i => i.checked).map(i => Number(i.value));
    return vals.length === 0 ? null : vals;
}

function populateDatesListForRange() {
    const inicio = document.getElementById('acomp-data-inicio')?.value;
    const fim = document.getElementById('acomp-data-fim')?.value;
    const sel = document.getElementById('acomp-dates-list');
    if (!sel) return;
    sel.innerHTML = '';
    if (!inicio || !fim) return;
    const dias = obterDiasDoPeriodo(inicio, fim);
    dias.forEach(d => {
        const opt = document.createElement('option');
        opt.value = d.toISOString().slice(0,10);
        opt.text = d.toLocaleDateString();
        opt.selected = true;
        sel.appendChild(opt);
    });
}

function populateDatesListForMonth() {
    const tipo = document.getElementById('acomp-tipo-comparacao')?.value;
    const monthEl = document.getElementById('acomp-month-compare');
    const sel = document.getElementById('acomp-compare-dates-list');
    if (!sel || !monthEl) return;
    sel.innerHTML = '';
    let base = monthEl.value; // YYYY-MM
    if (!base) {
        // if month not set and tipo is mes-anterior, try derive from start date
        const inicio = document.getElementById('acomp-data-inicio')?.value;
        if (inicio) {
            const d = new Date(inicio + 'T00:00:00');
            d.setMonth(d.getMonth() - (tipo === 'mes-anterior' ? 1 : 0));
            base = d.toISOString().slice(0,7);
            monthEl.value = base;
        } else return;
    }
    const [y,m] = base.split('-').map(Number);
    const first = new Date(y, m-1, 1);
    const last = new Date(y, m, 0);
    for (let d = new Date(first); d <= last; d.setDate(d.getDate()+1)) {
        const opt = document.createElement('option');
        opt.value = d.toISOString().slice(0,10);
        opt.text = d.toLocaleDateString();
        opt.selected = true;
        sel.appendChild(opt);
    }
}

function agregarPorDiaIndice(ots, inicioISO) {
    const dias = obterDiasDoPeriodo(inicioISO, inicioISO); // placeholder, will use diffs
    // We'll compute day index as days since inicioISO
    return ots.reduce((map, ot) => {
        const d = new Date(getDataISO(ot.data) + 'T12:00:00');
        const inicio = new Date(inicioISO + 'T00:00:00');
        const idx = Math.floor((d - inicio) / (24*60*60*1000));
        map[idx] = (map[idx] || 0) + (parseFloat(ot.valorServico) || 0);
        return map;
    }, {});
}

function desenharGraficoAcompanhamento(inicioISO, fimISO, dadosAtualMap, dadosCompMap) {
    const canvas = document.getElementById('acomp-chart');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const dias = obterDiasDoPeriodo(inicioISO, fimISO);
    // Clear
    ctx.clearRect(0,0,canvas.width,canvas.height);
    // Responsive scaling
    const DPR = window.devicePixelRatio || 1;
    canvas.width = canvas.clientWidth * DPR;
    canvas.height = canvas.clientHeight * DPR;
    ctx.scale(DPR, DPR);

    const W = canvas.clientWidth;
    const H = canvas.clientHeight;
    const padding = 40;
    const chartW = W - padding*2;
    const chartH = H - padding*2;

    // Build arrays
    const atualArr = dias.map((d,i) => dadosAtualMap[i] || 0);
    const compArr = dias.map((d,i) => dadosCompMap ? (dadosCompMap[i] || 0) : 0);
    const maxVal = Math.max(...atualArr, ...compArr, 10);

    // axes
    ctx.fillStyle = '#666'; ctx.font = '12px Arial';
    ctx.fillText('€', 6, padding - 6);

    // draw bars grouped
    const groupW = chartW / dias.length;
    const barW = Math.min(24, groupW * 0.36);
    dias.forEach((d,i) => {
        const xGroup = padding + i * groupW;
        // atual bar (left)
        const hA = (atualArr[i] / maxVal) * chartH;
        ctx.fillStyle = '#6c5ce7';
        ctx.fillRect(xGroup + (groupW/2 - barW - 3), padding + (chartH - hA), barW, hA);
        // comp bar (right)
        const hC = (compArr[i] / maxVal) * chartH;
        ctx.fillStyle = '#5a4bcf';
        ctx.fillRect(xGroup + (groupW/2 + 3), padding + (chartH - hC), barW, hC);
        // labels
        ctx.fillStyle = '#333'; ctx.font = '11px Arial';
        const label = String(d.getDate()).padStart(2,'0') + '/' + String(d.getMonth()+1).padStart(2,'0');
        ctx.fillText(label, xGroup + groupW/2 - 18, padding + chartH + 16);
    });

    // legend
    ctx.fillStyle = '#6c5ce7'; ctx.fillRect(W - padding - 120, padding - 28, 12, 12);
    ctx.fillStyle = '#333'; ctx.fillText('Período selecionado', W - padding - 100, padding - 18);
    ctx.fillStyle = '#5a4bcf'; ctx.fillRect(W - padding - 120, padding - 8, 12, 12);
    ctx.fillStyle = '#333'; ctx.fillText('Comparação', W - padding - 100, padding - -2);
}

function renderAcompanhamento(resAtual, resComparacao) {
    const principal = document.getElementById('acomp-resumo-principal');
    const tabela = document.getElementById('acomp-tabela-resultados');
    if (!principal || !tabela) return;

    principal.innerHTML = `
        <div style="display:flex; gap:18px; flex-wrap:wrap;">
            <div style="background:#fff;padding:12px;border-radius:8px;box-shadow:0 1px 4px rgba(0,0,0,0.06);">
                <div style="font-size:12px;color:#666;">OTs no período</div>
                <div style="font-weight:700;font-size:20px;">${resAtual.totalOTs}</div>
            </div>
            <div style="background:#fff;padding:12px;border-radius:8px;box-shadow:0 1px 4px rgba(0,0,0,0.06);">
                <div style="font-size:12px;color:#666;">Valor total (€)</div>
                <div style="font-weight:700;font-size:20px;">€ ${resAtual.totalValor.toFixed(2)}</div>
            </div>
            <div style="background:#fff;padding:12px;border-radius:8px;box-shadow:0 1px 4px rgba(0,0,0,0.06);">
                <div style="font-size:12px;color:#666;">Bônus Fora Hora (€)</div>
                <div style="font-weight:700;font-size:20px;">€ ${resAtual.totalBonusForaHora.toFixed(2)}</div>
            </div>
            <div style="background:#fff;padding:12px;border-radius:8px;box-shadow:0 1px 4px rgba(0,0,0,0.06);">
                <div style="font-size:12px;color:#666;">Prémios de Saída (€)</div>
                <div style="font-weight:700;font-size:20px;">€ ${resAtual.totalPremiosSaida.toFixed(2)}</div>
            </div>
        </div>
    `;

    let html = '<table style="width:100%;border-collapse:collapse;margin-top:12px;">';
    html += '<thead><tr><th style="text-align:left;padding:8px;border-bottom:1px solid #eee;">Métrica</th><th style="text-align:right;padding:8px;border-bottom:1px solid #eee;">Período</th>';
    if (resComparacao) html += '<th style="text-align:right;padding:8px;border-bottom:1px solid #eee;">Comparação</th><th style="text-align:right;padding:8px;border-bottom:1px solid #eee;">Diferença</th>';
    html += '</tr></thead><tbody>';

    function row(name, cur, cmp) {
        const diff = (cmp !== null && typeof cmp !== 'undefined') ? ( (typeof cur === 'number' ? cur : parseFloat(cur)) - (typeof cmp === 'number' ? cmp : parseFloat(String(cmp).replace(/[^0-9.-]+/g, '')) ) ) : 0;
        return `<tr><td style="padding:8px;border-bottom:1px solid #fafafa;">${name}</td><td style="padding:8px;text-align:right;border-bottom:1px solid #fafafa;">${cur}</td>${(cmp !== null && typeof cmp !== 'undefined') ? `<td style="padding:8px;text-align:right;border-bottom:1px solid #fafafa;">${cmp}</td><td style="padding:8px;text-align:right;border-bottom:1px solid #fafafa;">${diff >=0 ? '+' : ''}${diff}</td>` : ''}</tr>`;
    }

    html += row('OTs', resAtual.totalOTs, resComparacao ? resComparacao.totalOTs : null);
    html += row('Valor (€)', '€ ' + resAtual.totalValor.toFixed(2), resComparacao ? '€ ' + resComparacao.totalValor.toFixed(2) : null);
    html += row('Bônus Fora Hora (€)', '€ ' + resAtual.totalBonusForaHora.toFixed(2), resComparacao ? '€ ' + resComparacao.totalBonusForaHora.toFixed(2) : null);
    html += row('Prémios de Saída (€)', '€ ' + resAtual.totalPremiosSaida.toFixed(2), resComparacao ? '€ ' + resComparacao.totalPremiosSaida.toFixed(2) : null);

    html += '</tbody></table>';
    tabela.innerHTML = html;
}

function gerarAnalise() {
    // read selected date lists
    const inicio = document.getElementById('acomp-data-inicio')?.value || null;
    const fim = document.getElementById('acomp-data-fim')?.value || null;
    const selDias = Array.from(document.getElementById('acomp-dates-list')?.options || []).filter(o => o.selected).map(o => o.value);
    const selDiasComp = Array.from(document.getElementById('acomp-compare-dates-list')?.options || []).filter(o => o.selected).map(o => o.value);
    const tipoComparacao = document.getElementById('acomp-tipo-comparacao')?.value || 'mes-selecionado';

    const allOTs = JSON.parse(localStorage.getItem('ordensTrabalho') || '[]');
    // filter by selected explicit dates list
    const filtradoAtual = (selDias.length > 0) ? allOTs.filter(ot => selDias.includes(getDataISO(ot.data))) : filtrarOTsPorPeriodoEDias(allOTs, inicio, fim, null);
    const resAtual = calcularMetricasOTs(filtradoAtual);

    let resComparacao = null;
    let filtradoPrev = [];
    if (selDiasComp.length > 0) {
        filtradoPrev = allOTs.filter(ot => selDiasComp.includes(getDataISO(ot.data)));
        resComparacao = calcularMetricasOTs(filtradoPrev);
    } else if (tipoComparacao === 'mes-anterior' && inicio && fim) {
        // fallback: month-before for the selected period
        const iDate = new Date(inicio + 'T00:00:00');
        const fDate = new Date(fim + 'T23:59:59');
        const iPrev = new Date(iDate); iPrev.setMonth(iPrev.getMonth() - 1);
        const fPrev = new Date(fDate); fPrev.setMonth(fPrev.getMonth() - 1);
        const iPrevISO = iPrev.toISOString().slice(0,10);
        const fPrevISO = fPrev.toISOString().slice(0,10);
        filtradoPrev = filtrarOTsPorPeriodoEDias(allOTs, iPrevISO, fPrevISO, null);
        resComparacao = calcularMetricasOTs(filtradoPrev);
    }

    // Preparar dados por dia para o gráfico
    if (inicio && fim) {
        const start = new Date(inicio + 'T00:00:00');
        const end = new Date(fim + 'T23:59:59');
        const durationDays = Math.floor((end - start) / (24*60*60*1000)) + 1;

        const selectedCheckboxDays = getCheckboxWeekdays();
        const diasSemanaFilter = Array.isArray(selectedCheckboxDays) ? selectedCheckboxDays : dias;

        const atualMap = {};
        filtradoAtual.forEach(ot => {
            const d = new Date(getDataISO(ot.data) + 'T12:00:00');
            if (diasSemanaFilter && diasSemanaFilter.length > 0 && !diasSemanaFilter.includes(d.getDay())) return;
            const idx = Math.floor((d - start) / (24*60*60*1000));
            if (idx < 0 || idx >= durationDays) return;
            atualMap[idx] = (atualMap[idx] || 0) + (parseFloat(ot.valorServico) || 0);
        });

        let compMap = null;
        const tipoComp = document.getElementById('acomp-tipo-comparacao')?.value || 'mes-anterior';
        if (tipoComp === 'mes-anterior') {
            const prevStart = new Date(start);
            const prevEnd = new Date(end);
            prevStart.setMonth(prevStart.getMonth() - 1);
            prevEnd.setMonth(prevEnd.getMonth() - 1);
            const prevInicioISO = prevStart.toISOString().slice(0,10);
            const prevFimISO = prevEnd.toISOString().slice(0,10);
            const filtradoPrev = filtrarOTsPorPeriodoEDias(JSON.parse(localStorage.getItem('ordensTrabalho')||'[]'), prevInicioISO, prevFimISO, diasSemanaFilter);
            compMap = {};
            filtradoPrev.forEach(ot => {
                const d = new Date(getDataISO(ot.data) + 'T12:00:00');
                if (diasSemanaFilter && diasSemanaFilter.length > 0 && !diasSemanaFilter.includes(d.getDay())) return;
                const idx = Math.floor((d - prevStart) / (24*60*60*1000));
                if (idx < 0 || idx >= durationDays) return;
                compMap[idx] = (compMap[idx] || 0) + (parseFloat(ot.valorServico) || 0);
            });
        } else if (tipoComp === 'periodo-anterior') {
            const prevEnd = new Date(start);
            prevEnd.setDate(prevEnd.getDate() - 1);
            prevEnd.setHours(23,59,59,999);
            const prevStart = new Date(prevEnd);
            prevStart.setDate(prevEnd.getDate() - (durationDays - 1));
            prevStart.setHours(0,0,0,0);
            const prevInicioISO = prevStart.toISOString().slice(0,10);
            const prevFimISO = prevEnd.toISOString().slice(0,10);
            const filtradoPrev = filtrarOTsPorPeriodoEDias(JSON.parse(localStorage.getItem('ordensTrabalho')||'[]'), prevInicioISO, prevFimISO, diasSemanaFilter);
            compMap = {};
            filtradoPrev.forEach(ot => {
                const d = new Date(getDataISO(ot.data) + 'T12:00:00');
                if (diasSemanaFilter && diasSemanaFilter.length > 0 && !diasSemanaFilter.includes(d.getDay())) return;
                const idx = Math.floor((d - prevStart) / (24*60*60*1000));
                if (idx < 0 || idx >= durationDays) return;
                compMap[idx] = (compMap[idx] || 0) + (parseFloat(ot.valorServico) || 0);
            });
        }

        desenharGraficoAcompanhamento(inicio, fim, atualMap, compMap);
    }

    renderAcompanhamento(resAtual, resComparacao);
}

function obterInicioFimSemanaPorData(isoDate) {
    if (!isoDate) return null;
    const d = new Date(isoDate + 'T12:00:00');
    // Ajustar para começar a semana na segunda-feira (1)
    const dia = d.getDay(); // 0..6 (0=domingo)
    const diffToMonday = (dia === 0) ? -6 : (1 - dia);
    const monday = new Date(d);
    monday.setDate(d.getDate() + diffToMonday);
    monday.setHours(0,0,0,0);
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);
    sunday.setHours(23,59,59,999);
    return { inicioISO: monday.toISOString().slice(0,10), fimISO: sunday.toISOString().slice(0,10) };
}

function gerarAnaliseSemana() {
    const dataSemana = document.getElementById('acomp-data-semana')?.value;
    if (!dataSemana) {
        alert('Selecione a data da semana que quer analisar.');
        return;
    }
    const periodo = obterInicioFimSemanaPorData(dataSemana);
    if (!periodo) return;
    // preencher os campos de inicio/fim para reaproveitar gerarAnalise
    document.getElementById('acomp-data-inicio').value = periodo.inicioISO;
    document.getElementById('acomp-data-fim').value = periodo.fimISO;
    gerarAnalise();
}

function limparAcompanhamentoSemana() {
    document.getElementById('acomp-data-semana').value = '';
    document.getElementById('acomp-data-inicio').value = '';
    document.getElementById('acomp-data-fim').value = '';
    document.getElementById('acomp-dias-semana').selectedIndex = -1;
    document.getElementById('acomp-comparar-mes-anterior').checked = false;
    document.getElementById('acomp-resumo-principal').innerHTML = '';
    document.getElementById('acomp-tabela-resultados').innerHTML = '';
}

function gerarComparacaoSemana() {
    const picked = document.getElementById('acomp-week-picker')?.value;
    if (!picked) { alert('Selecione uma data dentro da semana que quer comparar.'); return; }
    // compute monday..sunday for the picked date
    const d = new Date(picked + 'T12:00:00');
    const dia = d.getDay();
    const diffToMonday = (dia === 0) ? -6 : (1 - dia);
    const monday = new Date(d); monday.setDate(d.getDate() + diffToMonday); monday.setHours(0,0,0,0);
    const sunday = new Date(monday); sunday.setDate(monday.getDate() + 6); sunday.setHours(23,59,59,999);

    // previous-month same-week: move both start and end one month back
    const prevMonday = new Date(monday); prevMonday.setMonth(prevMonday.getMonth() -1);
    const prevSunday = new Date(sunday); prevSunday.setMonth(prevSunday.getMonth() -1);

    const allOTs = JSON.parse(localStorage.getItem('ordensTrabalho') || '[]');

    // aggregate by day index (0..6) for counts and sums
    const atualCounts = Array(7).fill(0);
    const atualSums = Array(7).fill(0);
    const prevCounts = Array(7).fill(0);
    const prevSums = Array(7).fill(0);

    allOTs.forEach(ot => {
        const otDate = new Date(getDataISO(ot.data) + 'T12:00:00');
        if (otDate >= monday && otDate <= sunday) {
            const idx = Math.floor((otDate - monday) / (24*60*60*1000));
            atualCounts[idx] += 1;
            atualSums[idx] += parseFloat(ot.valorServico) || 0;
        }
        if (otDate >= prevMonday && otDate <= prevSunday) {
            const idx = Math.floor((otDate - prevMonday) / (24*60*60*1000));
            prevCounts[idx] += 1;
            prevSums[idx] += parseFloat(ot.valorServico) || 0;
        }
    });

    // build maps compatible with desenharGraficoAcompanhamento: map idx->value (use sums)
    const atualMap = {};
    const prevMap = {};
    for (let i=0;i<7;i++){ atualMap[i]=atualSums[i]||0; prevMap[i]=prevSums[i]||0; }

    // prepare labels/dates for chart: monday..sunday ISO
    const inicioISO = monday.toISOString().slice(0,10);
    const fimISO = sunday.toISOString().slice(0,10);

    desenharGraficoAcompanhamento(inicioISO, fimISO, atualMap, prevMap);

    // render summary cards: total OTs, total valor, and delta vs prev
    const totalAtualOTs = atualCounts.reduce((s,v)=>s+v,0);
    const totalPrevOTs = prevCounts.reduce((s,v)=>s+v,0);
    const totalAtualValor = atualSums.reduce((s,v)=>s+v,0);
    const totalPrevValor = prevSums.reduce((s,v)=>s+v,0);

    const principal = document.getElementById('acomp-resumo-principal');
    if (principal) {
        principal.innerHTML = `
            <div class="acomp-card"><small>OTs na semana</small><strong>${totalAtualOTs}</strong></div>
            <div class="acomp-card"><small>Valor semana</small><strong>€ ${totalAtualValor.toFixed(2)}</strong></div>
            <div class="acomp-card"><small>Variação OTs</small><strong>${totalPrevOTs===0?'+':((totalAtualOTs-totalPrevOTs)>0?'+':'')}${totalAtualOTs-totalPrevOTs}</strong></div>
            <div class="acomp-card"><small>Variação Valor</small><strong>€ ${(totalAtualValor-totalPrevValor).toFixed(2)}</strong></div>
        `;
    }
}

function compararDuasSemanas() {
    const a = document.getElementById('acomp-week-a')?.value;
    const b = document.getElementById('acomp-week-b')?.value;
    if (!a || !b) { alert('Selecione ambas as semanas (um dia de cada semana).'); return; }

    function weekRangeFromDate(iso) {
        const d = new Date(iso + 'T12:00:00');
        const dia = d.getDay();
        const diffToMonday = (dia === 0) ? -6 : (1 - dia);
        const monday = new Date(d); monday.setDate(d.getDate() + diffToMonday); monday.setHours(0,0,0,0);
        const sunday = new Date(monday); sunday.setDate(monday.getDate() + 6); sunday.setHours(23,59,59,999);
        return { monday, sunday };
    }

    const rangeA = weekRangeFromDate(a);
    const rangeB = weekRangeFromDate(b);
    const allOTs = JSON.parse(localStorage.getItem('ordensTrabalho') || '[]');

    const countsA = Array(7).fill(0), sumsA = Array(7).fill(0);
    const countsB = Array(7).fill(0), sumsB = Array(7).fill(0);

    allOTs.forEach(ot => {
        const otDate = new Date(getDataISO(ot.data) + 'T12:00:00');
        if (otDate >= rangeA.monday && otDate <= rangeA.sunday) {
            const idx = Math.floor((otDate - rangeA.monday) / (24*60*60*1000));
            countsA[idx] += 1; sumsA[idx] += parseFloat(ot.valorServico) || 0;
        }
        if (otDate >= rangeB.monday && otDate <= rangeB.sunday) {
            const idx = Math.floor((otDate - rangeB.monday) / (24*60*60*1000));
            countsB[idx] += 1; sumsB[idx] += parseFloat(ot.valorServico) || 0;
        }
    });

    // Draw A and B charts (values)
    drawSmallWeekChart('acomp-chart-a', sumsA, rangeA.monday);
    drawSmallWeekChart('acomp-chart-b', sumsB, rangeB.monday);

    // Summary
    const totalAOTs = countsA.reduce((s,v)=>s+v,0), totalBOTs = countsB.reduce((s,v)=>s+v,0);
    const totalAVal = sumsA.reduce((s,v)=>s+v,0), totalBVal = sumsB.reduce((s,v)=>s+v,0);
    const principal = document.getElementById('acomp-resumo-principal');
    if (principal) {
        principal.innerHTML = `
            <div class="acomp-card"><small>Semana A - OTs</small><strong>${totalAOTs}</strong></div>
            <div class="acomp-card"><small>Semana A - Valor</small><strong>€ ${totalAVal.toFixed(2)}</strong></div>
            <div class="acomp-card"><small>Semana B - OTs</small><strong>${totalBOTs}</strong></div>
            <div class="acomp-card"><small>Semana B - Valor</small><strong>€ ${totalBVal.toFixed(2)}</strong></div>
        `;
    }
}

function drawSmallWeekChart(canvasId, valuesArr, mondayDate) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const DPR = window.devicePixelRatio || 1;
    canvas.width = canvas.clientWidth * DPR; canvas.height = canvas.clientHeight * DPR;
    ctx.scale(DPR, DPR);
    ctx.clearRect(0,0,canvas.clientWidth, canvas.clientHeight);
    const W = canvas.clientWidth, H = canvas.clientHeight; const padding=36;
    const chartW = W - padding*2, chartH = H - padding*2;
    const maxV = Math.max(...valuesArr,10);
    const groupW = chartW / 7; const barW = Math.min(26, groupW*0.6);
    valuesArr.forEach((v,i)=>{
        const x = padding + i*groupW + (groupW/2 - barW/2);
        const h = (v / maxV) * chartH;
        ctx.fillStyle = '#6c5ce7'; ctx.fillRect(x, padding + (chartH - h), barW, h);
        ctx.fillStyle='#333'; ctx.font='12px Arial';
        const labelDate = new Date(mondayDate); labelDate.setDate(labelDate.getDate()+i);
        const lbl = String(labelDate.getDate()).padStart(2,'0')+'/'+String(labelDate.getMonth()+1).padStart(2,'0');
        ctx.fillText(lbl, x-6, padding+chartH+16);
    });
}

// --- Week/calendar helpers (A/B) ---
function getWeekFromDateISO(isoDate) {
    const d = new Date(isoDate + 'T12:00:00');
    const dia = d.getDay();
    const diffToMonday = (dia === 0) ? -6 : (1 - dia);
    const monday = new Date(d); monday.setDate(d.getDate() + diffToMonday); monday.setHours(0,0,0,0);
    const sunday = new Date(monday); sunday.setDate(monday.getDate() + 6); sunday.setHours(23,59,59,999);
    return { monday, sunday };
}

function shiftWeek(which, offsetWeeks) {
    const dateEl = document.getElementById(`acomp-week-${which.toLowerCase()}-date`);
    if (!dateEl) return;
    const cur = dateEl.value ? new Date(dateEl.value + 'T12:00:00') : new Date();
    cur.setDate(cur.getDate() + offsetWeeks*7);
    dateEl.value = cur.toISOString().slice(0,10);
    syncWeekFromDate(which);
}

function resetWeekToToday(which) {
    const dateEl = document.getElementById(`acomp-week-${which.toLowerCase()}-date`);
    if (!dateEl) return;
    const today = new Date(); dateEl.value = today.toISOString().slice(0,10);
    syncWeekFromDate(which);
}

function updateWeekInputsFromMonth(which) {
    // if month/year changes, set the date input to the first day of that month
    const monthEl = document.getElementById(`acomp-week-${which.toLowerCase()}-month`);
    const yearEl = document.getElementById(`acomp-week-${which.toLowerCase()}-year`);
    const dateEl = document.getElementById(`acomp-week-${which.toLowerCase()}-date`);
    if (!monthEl || !yearEl || !dateEl) return;
    const m = monthEl.value; if (!m) return;
    const [y,mm] = m.split('-').map(Number);
    const year = yearEl.value ? Number(yearEl.value) : y;
    const d = new Date(year, mm-1, 1);
    dateEl.value = d.toISOString().slice(0,10);
    syncWeekFromDate(which);
}

function syncWeekFromDate(which) {
    // ensure month and year inputs reflect the chosen date
    const dateEl = document.getElementById(`acomp-week-${which.toLowerCase()}-date`);
    const monthEl = document.getElementById(`acomp-week-${which.toLowerCase()}-month`);
    const yearEl = document.getElementById(`acomp-week-${which.toLowerCase()}-year`);
    if (!dateEl) return;
    const val = dateEl.value; if (!val) return;
    const d = new Date(val + 'T12:00:00');
    if (monthEl) monthEl.value = d.toISOString().slice(0,7);
    if (yearEl) yearEl.value = d.getFullYear();
}

// Update compararDuasSemanas to also build month comparison
function compararDuasSemanas() {
    const da = document.getElementById('acomp-week-a-date')?.value;
    const db = document.getElementById('acomp-week-b-date')?.value;
    if (!da || !db) { alert('Escolha uma data para cada semana (qualquer dia da semana).'); return; }
    const rangeA = getWeekFromDateISO(da);
    const rangeB = getWeekFromDateISO(db);
    const allOTs = JSON.parse(localStorage.getItem('ordensTrabalho') || '[]');

    const countsA = Array(7).fill(0), sumsA = Array(7).fill(0);
    const countsB = Array(7).fill(0), sumsB = Array(7).fill(0);
    allOTs.forEach(ot => {
        const otDate = new Date(getDataISO(ot.data) + 'T12:00:00');
        if (otDate >= rangeA.monday && otDate <= rangeA.sunday) {
            const idx = Math.floor((otDate - rangeA.monday) / (24*60*60*1000));
            countsA[idx]++; sumsA[idx]+=parseFloat(ot.valorServico)||0;
        }
        if (otDate >= rangeB.monday && otDate <= rangeB.sunday) {
            const idx = Math.floor((otDate - rangeB.monday) / (24*60*60*1000));
            countsB[idx]++; sumsB[idx]+=parseFloat(ot.valorServico)||0;
        }
    });

    drawSmallWeekChart('acomp-chart-a', sumsA, rangeA.monday);
    drawSmallWeekChart('acomp-chart-b', sumsB, rangeB.monday);

    // summary cards
    const totalAOTs = countsA.reduce((s,v)=>s+v,0), totalBOTs = countsB.reduce((s,v)=>s+v,0);
    const totalAVal = sumsA.reduce((s,v)=>s+v,0), totalBVal = sumsB.reduce((s,v)=>s+v,0);
    const principal = document.getElementById('acomp-resumo-principal');
    if (principal) {
        principal.innerHTML = `
            <div class="acomp-card"><small>Semana A - OTs</small><strong>${totalAOTs}</strong></div>
            <div class="acomp-card"><small>Semana A - Valor</small><strong>€ ${totalAVal.toFixed(2)}</strong></div>
            <div class="acomp-card"><small>Semana B - OTs</small><strong>${totalBOTs}</strong></div>
            <div class="acomp-card"><small>Semana B - Valor</small><strong>€ ${totalBVal.toFixed(2)}</strong></div>
        `;
    }

    // month-to-month chart: aggregate month totals for the months containing monday of A and monday of B
    const monthAStart = new Date(rangeA.monday.getFullYear(), rangeA.monday.getMonth(), 1);
    const monthAEnd = new Date(rangeA.monday.getFullYear(), rangeA.monday.getMonth()+1, 0);
    const monthBStart = new Date(rangeB.monday.getFullYear(), rangeB.monday.getMonth(), 1);
    const monthBEnd = new Date(rangeB.monday.getFullYear(), rangeB.monday.getMonth()+1, 0);

    // build arrays month-wise: for simplicity show both months side-by-side day-by-day up to max days
    const daysA = Math.ceil((monthAEnd - monthAStart)/(24*60*60*1000))+1;
    const daysB = Math.ceil((monthBEnd - monthBStart)/(24*60*60*1000))+1;
    const maxDays = Math.max(daysA, daysB);
    const mapA = Array(maxDays).fill(0), mapB = Array(maxDays).fill(0);
    allOTs.forEach(ot=>{
        const od = new Date(getDataISO(ot.data)+'T12:00:00');
        if (od>=monthAStart && od<=monthAEnd) {
            const idx = Math.floor((od - monthAStart)/(24*60*60*1000));
            mapA[idx] += parseFloat(ot.valorServico)||0;
        }
        if (od>=monthBStart && od<=monthBEnd) {
            const idx = Math.floor((od - monthBStart)/(24*60*60*1000));
            mapB[idx] += parseFloat(ot.valorServico)||0;
        }
    });

    drawMonthComparisonChart('acomp-chart-month', mapA, mapB, monthAStart, monthBStart);
}

function drawMonthComparisonChart(canvasId, arrA, arrB, startA, startB) {
    const canvas = document.getElementById(canvasId); if(!canvas) return;
    const ctx = canvas.getContext('2d'); const DPR = window.devicePixelRatio||1;
    canvas.width = canvas.clientWidth * DPR; canvas.height = canvas.clientHeight * DPR; ctx.scale(DPR,DPR);
    ctx.clearRect(0,0,canvas.clientWidth,canvas.clientHeight);
    const W=canvas.clientWidth, H=canvas.clientHeight, pad=40; const chartW=W-pad*2, chartH=H-pad*2;
    const maxV = Math.max(...arrA, ...arrB, 10);
    const groupW = chartW / Math.max(arrA.length, arrB.length);
    const barW = Math.min(10, groupW*0.4);
    // draw A bars (upper row)
    arrA.forEach((v,i)=>{
        const x = pad + i*groupW + (groupW/2 - barW - 2);
        const h = (v/maxV)*chartH;
        ctx.fillStyle='#6c5ce7'; ctx.fillRect(x, pad + (chartH - h), barW, h);
        ctx.fillStyle='#333'; ctx.font='11px Arial'; const dt = new Date(startA); dt.setDate(dt.getDate()+i);
        ctx.fillText(String(dt.getDate()).padStart(2,'0'), x-3, pad+chartH+14);
    });
    // draw B bars (shifted right)
    arrB.forEach((v,i)=>{
        const x = pad + i*groupW + (groupW/2 + 2);
        const h = (v/maxV)*chartH;
        ctx.fillStyle='#5a4bcf'; ctx.fillRect(x, pad + (chartH - h), barW, h);
    });
    // legend
    ctx.fillStyle='#6c5ce7'; ctx.fillRect(W - pad - 160, pad - 26, 12, 12); ctx.fillStyle='#333'; ctx.fillText('Mês A', W-pad-140, pad-16);
    ctx.fillStyle='#5a4bcf'; ctx.fillRect(W - pad -160, pad - 6, 12, 12); ctx.fillStyle='#333'; ctx.fillText('Mês B', W-pad-140, pad+4);
}
let touchStartX = 0;
let touchEndX = 0;
let touchStartY = 0;
let touchEndY = 0;
const swipeThreshold = 80; // pixels mínimos para considerar swipe

document.addEventListener('DOMContentLoaded', function() {
    const container = document.querySelector('.container');
    if (!container) return;
    
    container.addEventListener('touchstart', function(e) {
        // Ignorar se estiver dentro de tabela (para permitir scroll horizontal)
        if (e.target.closest('.table-responsive')) return;
        // Ignorar se estiver em input/textarea/select
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') return;
        
        touchStartX = e.changedTouches[0].screenX;
        touchStartY = e.changedTouches[0].screenY;
    }, { passive: true });
    
    container.addEventListener('touchend', function(e) {
        // Ignorar se estiver dentro de tabela
        if (e.target.closest('.table-responsive')) return;
        // Ignorar se estiver em input/textarea/select
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') return;
        
        touchEndX = e.changedTouches[0].screenX;
        touchEndY = e.changedTouches[0].screenY;
        
        handleSwipe();
    }, { passive: true });
});

function handleSwipe() {
    const diffX = touchEndX - touchStartX;
    const diffY = touchEndY - touchStartY;
    
    // Verificar se é swipe horizontal (e não vertical)
    if (Math.abs(diffX) > Math.abs(diffY) && Math.abs(diffX) > swipeThreshold) {
        const abaAtual = document.querySelector('.tab-content.active').id;
        
        if (diffX > 0) {
            // Swipe para direita - voltar para aba anterior
            if (abaAtual === 'aba-logistica') {
                mostrarAba('ordens');
            }
        } else {
            // Swipe para esquerda - ir para próxima aba
            if (abaAtual === 'aba-ordens') {
                mostrarAba('logistica');
            }
        }
    }
}

// ==================== SOM DE BEEP ====================
function tocarSomBeep() {
    try {
        // Criar contexto de áudio
        const audioContext = new (window.AudioContext || window.webkitAudioContext)();
        const oscillator = audioContext.createOscillator();
        const gainNode = audioContext.createGain();
        
        // Configurar som
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(800, audioContext.currentTime); // Frequência 800Hz
        oscillator.connect(gainNode);
        gainNode.connect(audioContext.destination);
        
        // Volume e duração
        gainNode.gain.setValueAtTime(0.3, audioContext.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.2);
        
        // Tocar beep
        oscillator.start(audioContext.currentTime);
        oscillator.stop(audioContext.currentTime + 0.2);
    } catch (error) {
        console.log('Não foi possível tocar o som:', error);
    }
}




