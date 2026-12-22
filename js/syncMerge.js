// Mesclagem pura dos snapshots de sincronização.
// Um aparelho velho nunca substitui o snapshot inteiro do outro: registros
// dos dois lados são unidos e, num conflito do mesmo registro, o lado com
// salvamento mais novo vence nos campos simples, sem apagar equipamentos ou
// materiais que só existam no outro lado.

function clone(valor) {
  return valor == null ? valor : JSON.parse(JSON.stringify(valor));
}

export function snapshotIgual(a, b) {
  return estavel(a) === estavel(b);
}

function estavel(valor) {
  if (Array.isArray(valor)) return '[' + valor.map(estavel).join(',') + ']';
  if (valor && typeof valor === 'object') {
    return '{' + Object.keys(valor).sort().map((k) => JSON.stringify(k) + ':' + estavel(valor[k])).join(',') + '}';
  }
  return JSON.stringify(valor);
}

function normOT(valor) {
  return String(valor || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

// ── Tombstones de ordens apagadas ─────────────────────────────────────
// Apagar uma OT grava um tombstone sincronizado (ordensApagadas). Sem ele,
// a mesclagem por registro unia os dois aparelhos e a ordem apagada num
// voltava do outro/nuvem/backup. Regra de recriação: uma ordem criada ou
// reimportada DEPOIS da exclusão tem id/carimbo novo e sobrevive; cópias
// anteriores à exclusão (mesmo id, ou mesmo número+data) continuam fora.
function dataISODe(valor) {
  const bruto = String(valor || '').trim();
  let m = bruto.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return m[1] + '-' + m[2].padStart(2, '0') + '-' + m[3].padStart(2, '0');
  m = bruto.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return m[3] + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0');
  return '';
}
function impressaoOT(ot) {
  const equip = (Array.isArray(ot?.equipamentos) ? ot.equipamentos : [])
    .map((e) => serialEquipamento(e).toUpperCase()).filter(Boolean).sort();
  const mat = (Array.isArray(ot?.materiaisUsados) ? ot.materiaisUsados : [])
    .map((m) => chaveMaterial(m)).filter(Boolean).sort();
  return estavel({
    numeroOT: normOT(ot?.numeroOT || ot?.ot),
    data: dataISODe(ot?.data || ot?.dataOrdem),
    tipo: String(ot?.tipoServico || ot?.tipoTrabalho || ot?.tipo || ''),
    valor: parseFloat(ot?.valorServico) || 0,
    equipamentos: equip,
    materiais: mat
  });
}
export function criarTombstoneOT(ot, apagadoEm) {
  const id = ot && ot.id != null && ot.id !== '' ? String(ot.id) : null;
  return {
    chave: id ? 'id:' + id : 'sem-id:' + impressaoOT(ot || {}),
    id,
    numeroOT: normOT(ot?.numeroOT || ot?.ot),
    data: dataISODe(ot?.data || ot?.dataOrdem),
    impressao: impressaoOT(ot || {}),
    apagadoEm: apagadoEm || new Date().toISOString()
  };
}
function criadoEmMs(registro) {
  for (const campo of ['guardadoEm', 'criadoEm', 'createdAt']) {
    const t = Date.parse(registro?.[campo] || '');
    if (!Number.isNaN(t)) return t;
  }
  const id = Number(registro?.id);
  // ids do app são Date.now() (ms). Ids pequenos/antigos não são carimbo.
  if (Number.isFinite(id) && id > 946684800000 && id < 4102444800000) return id;
  return null;
}
export function registroApagado(registro, tombstones) {
  if (!registro || typeof registro !== 'object') return false;
  for (const t of Array.isArray(tombstones) ? tombstones : []) {
    if (!t) continue;
    if (t.id != null && registro.id != null && String(registro.id) === String(t.id)) return true;
    const apagadoMs = Date.parse(t.apagadoEm || '');
    const criadoMs = criadoEmMs(registro);
    const anterior = Number.isNaN(apagadoMs) || criadoMs === null || criadoMs <= apagadoMs;
    if (!anterior) continue;
    const numero = normOT(registro.numeroOT || registro.ot);
    if (t.numeroOT && numero && numero === t.numeroOT) {
      const dataReg = dataISODe(registro.data || registro.dataOrdem);
      if (!t.data || !dataReg || dataReg === t.data) return true;
    }
    if (t.id == null && registro.id == null && t.impressao && impressaoOT(registro) === t.impressao) return true;
  }
  return false;
}
function unirTombstones(a, b) {
  const mapa = new Map();
  for (const t of [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])]) {
    if (!t || typeof t !== 'object') continue;
    const chave = t.chave || (t.id != null ? 'id:' + t.id : 'sem-id:' + (t.impressao || estavel(t)));
    const atual = mapa.get(chave);
    if (!atual || String(t.apagadoEm || '') > String(atual.apagadoEm || '')) {
      mapa.set(chave, { ...clone(t), chave });
    }
  }
  return [...mapa.values()];
}

function serialEquipamento(item) {
  if (!item) return '';
  const bruto = typeof item === 'object' ? (item.serial || item.mac || item.nome || '') : item;
  return String(bruto).replace(/^(Router|Deco|Mesh|Chip)\s*[—-]\s*/i, '').replace(/\s*\(\d+\)\s*$/, '').trim();
}

function chaveMaterial(item) {
  const nome = String(typeof item === 'object' && item ? (item.nome || item.descricao || item.codigo || '') : item || '');
  const codigo = nome.match(/^\d{5,7}\b/);
  return codigo ? codigo[0] : nome.trim().toLowerCase();
}

function unirEquipamentos(a, b) {
  const vistos = new Set();
  const saida = [];
  for (const item of [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])]) {
    const serial = serialEquipamento(item);
    if (!serial || vistos.has(serial.toUpperCase())) continue;
    vistos.add(serial.toUpperCase());
    saida.push(typeof item === 'object' && item ? clone(item) : serial);
  }
  return saida;
}

function unirMateriais(a, b) {
  const mapa = new Map();
  for (const item of [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])]) {
    if (!item) continue;
    const chave = chaveMaterial(item);
    if (!chave) continue;
    const atual = mapa.get(chave);
    if (!atual) {
      mapa.set(chave, clone(item));
      continue;
    }
    if (typeof atual === 'object' && typeof item === 'object') {
      atual.quantidade = Math.max(parseFloat(atual.quantidade) || 0, parseFloat(item.quantidade) || 0) || atual.quantidade;
      if (!atual.nome && item.nome) atual.nome = item.nome;
    }
  }
  return [...mapa.values()];
}

function unirAdicionais(a, b) {
  const vistos = new Set();
  const saida = [];
  for (const item of [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])]) {
    if (!item) continue;
    const chave = typeof item === 'object'
      ? String(item.codigo || item.item || item.nome || item.descricao || item.tipologia || '').toLowerCase()
      : String(item).toLowerCase();
    if (!chave || vistos.has(chave)) continue;
    vistos.add(chave);
    saida.push(clone(item));
  }
  return saida;
}

function vazio(valor) {
  return valor === undefined || valor === null || valor === '' || valor === '—' ||
    (Array.isArray(valor) && valor.length === 0);
}

function riqueza(registro) {
  return Object.keys(registro || {}).reduce((total, chave) => {
    const valor = registro[chave];
    if (Array.isArray(valor)) return total + valor.length;
    if (valor && typeof valor === 'object') return total + Object.keys(valor).length;
    return total + (vazio(valor) ? 0 : 1);
  }, 0);
}

function mesclarRegistro(local, remoto, localVence) {
  if (!local || typeof local !== 'object') return clone(remoto);
  if (!remoto || typeof remoto !== 'object') return clone(local);
  // Sem carimbo por registro, um aparelho preso pode ter carimbo novo com
  // conteúdo velho. O registro com mais informação preenchida vence nos
  // campos simples; em empate, o salvamento mais novo. Edição real que só
  // muda um valor mantém a riqueza e vence pelo carimbo; a cópia velha,
  // subconjunto do registro novo, não ressuscita valores antigos.
  const riquezaLocal = riqueza(local);
  const riquezaRemota = riqueza(remoto);
  const localGanha = riquezaLocal !== riquezaRemota ? riquezaLocal > riquezaRemota : localVence;
  const vencedor = localGanha ? local : remoto;
  const perdedor = localGanha ? remoto : local;
  const saida = { ...clone(perdedor), ...clone(vencedor) };
  for (const [chave, valor] of Object.entries(perdedor)) {
    if (vazio(saida[chave]) && !vazio(valor)) saida[chave] = clone(valor);
  }
  if (Array.isArray(local.equipamentos) || Array.isArray(remoto.equipamentos)) {
    saida.equipamentos = unirEquipamentos(remoto.equipamentos, local.equipamentos);
  }
  if (Array.isArray(local.materiaisUsados) || Array.isArray(remoto.materiaisUsados)) {
    saida.materiaisUsados = unirMateriais(remoto.materiaisUsados, local.materiaisUsados);
  }
  if (Array.isArray(local.adicionais) || Array.isArray(remoto.adicionais)) {
    saida.adicionais = unirAdicionais(remoto.adicionais, local.adicionais);
  }
  if (local.equipamentosCategorias || remoto.equipamentosCategorias) {
    saida.equipamentosCategorias = {
      ...(remoto.equipamentosCategorias || {}),
      ...(local.equipamentosCategorias || {})
    };
  }
  // No Relatório, equipamentos/materiais são texto com uma linha por item.
  for (const chave of ['equipamentos', 'materiais']) {
    if (typeof local[chave] === 'string' || typeof remoto[chave] === 'string') {
      const linhas = [];
      for (const fonte of [remoto[chave], local[chave]]) {
        String(fonte || '').split('\n').forEach((linha) => {
          const limpa = linha.trim();
          if (limpa && limpa !== '—' && !linhas.includes(limpa)) linhas.push(limpa);
        });
      }
      saida[chave] = linhas.join('\n') || '—';
    }
  }
  return saida;
}

function chaveRegistro(chave, item) {
  if (item == null) return '';
  if (typeof item !== 'object') return String(item);
  if (chave === 'ordensTrabalho') {
    if (item.id != null) return 'id:' + item.id;
    return 'ot:' + normOT(item.numeroOT || item.ot) + '|' + String(item.data || '').slice(0, 10);
  }
  if (chave === 'ordensApagadas') {
    return item.chave || (item.id != null ? 'id:' + item.id : 'sem-id:' + (item.impressao || estavel(item)));
  }
  if (chave === 'controlePrints') {
    const ot = normOT(item.ot || item.numeroOT);
    return ot ? 'ot:' + ot : estavel(item);
  }
  if (item.id != null) return 'id:' + item.id;
  if (chave === 'materiaisEstoque') return 'mat:' + chaveMaterial(item);
  if (chave === 'registrosLogistica') return 'log:' + String(item.data || item.dataISO || '') + '|' + estavel(item);
  return estavel(item);
}

function mesclarLista(chave, local, remoto, localVence) {
  const mapa = new Map();
  for (const item of Array.isArray(remoto) ? remoto : []) {
    const k = chaveRegistro(chave, item);
    if (k) mapa.set(k, clone(item));
  }
  for (const item of Array.isArray(local) ? local : []) {
    const k = chaveRegistro(chave, item);
    if (!k) continue;
    mapa.set(k, mapa.has(k) ? mesclarRegistro(item, mapa.get(k), localVence) : clone(item));
  }
  // A ordem da lista é dado do usuário (ex.: "Organizar por data"):
  // segue o lado do salvamento mais novo, com os registros que só
  // existem no outro lado acrescentados no fim, sem apagar nenhum.
  const primeira = localVence ? local : remoto;
  const segunda = localVence ? remoto : local;
  const saida = [];
  const emitidos = new Set();
  for (const fonte of [primeira, segunda]) {
    for (const item of Array.isArray(fonte) ? fonte : []) {
      const k = chaveRegistro(chave, item);
      if (!k || emitidos.has(k) || !mapa.has(k)) continue;
      emitidos.add(k);
      saida.push(mapa.get(k));
    }
  }
  return saida;
}

function mesclarObjeto(chave, local, remoto, localVence) {
  if (chave === 'historicoOTPorMes') {
    const saida = {};
    const meses = new Set([...Object.keys(remoto || {}), ...Object.keys(local || {})]);
    for (const mes of meses) {
      saida[mes] = mesclarLista('ordensTrabalho', local?.[mes], remoto?.[mes], localVence);
    }
    return saida;
  }
  if (chave === 'premiosFestivosPorDia') {
    const saida = {};
    const dias = new Set([...Object.keys(remoto || {}), ...Object.keys(local || {})]);
    for (const dia of dias) {
      const l = local?.[dia];
      const r = remoto?.[dia];
      if (!l) saida[dia] = clone(r);
      else if (!r) saida[dia] = clone(l);
      else saida[dia] = clone((parseFloat(l.valor) || 0) > (parseFloat(r.valor) || 0) ? l : r);
    }
    return saida;
  }
  const vencedor = localVence ? local : remoto;
  const perdedor = localVence ? remoto : local;
  if (!vencedor || typeof vencedor !== 'object') return clone(perdedor ?? vencedor ?? null);
  if (!perdedor || typeof perdedor !== 'object') return clone(vencedor);
  const saida = { ...clone(perdedor), ...clone(vencedor) };
  for (const [k, valor] of Object.entries(perdedor)) {
    if (vazio(saida[k]) && !vazio(valor)) saida[k] = clone(valor);
  }
  return saida;
}

export function mesclarSnapshots(local, remoto, opcoes = {}) {
  const localAt = opcoes.localAt || '';
  const remotoAt = opcoes.remotoAt || '';
  const localVence = !!(localAt && (!remotoAt || localAt > remotoAt));
  const saida = {};
  const chaves = new Set([...Object.keys(remoto || {}), ...Object.keys(local || {})]);
  for (const chave of chaves) {
    const l = local?.[chave];
    const r = remoto?.[chave];
    if (Array.isArray(l) || Array.isArray(r)) {
      saida[chave] = mesclarLista(chave, l, r, localVence);
    } else if ((l && typeof l === 'object') || (r && typeof r === 'object')) {
      saida[chave] = mesclarObjeto(chave, l, r, localVence);
    } else {
      const vencedor = localVence ? l : r;
      const perdedor = localVence ? r : l;
      saida[chave] = vazio(vencedor) && !vazio(perdedor) ? perdedor : (vencedor ?? perdedor ?? null);
    }
  }
  // Tombstones vencem a união de registros: ordem apagada não volta do
  // outro aparelho, da nuvem, do histórico nem de backup antigo.
  const tombstones = unirTombstones(local?.ordensApagadas, remoto?.ordensApagadas);
  if (tombstones.length || local?.ordensApagadas || remoto?.ordensApagadas) saida.ordensApagadas = tombstones;
  if (tombstones.length) {
    if (Array.isArray(saida.ordensTrabalho)) {
      saida.ordensTrabalho = saida.ordensTrabalho.filter((ot) => !registroApagado(ot, tombstones));
    }
    if (saida.historicoOTPorMes && typeof saida.historicoOTPorMes === 'object') {
      for (const mes of Object.keys(saida.historicoOTPorMes)) {
        if (Array.isArray(saida.historicoOTPorMes[mes])) {
          saida.historicoOTPorMes[mes] = saida.historicoOTPorMes[mes]
            .filter((ot) => !registroApagado(ot, tombstones));
        }
      }
    }
    if (Array.isArray(saida.controlePrints)) {
      saida.controlePrints = saida.controlePrints.filter((r) => !registroApagado(r, tombstones));
    }
  }
  const apagados = new Set((saida.controlePrintsApagados || []).map((ot) => normOT(ot)));
  if (apagados.size && Array.isArray(saida.controlePrints)) {
    saida.controlePrints = saida.controlePrints.filter((r) => {
      if (!apagados.has(normOT(r?.ot || r?.numeroOT))) return true;
      // Print reimportado depois da exclusão da ordem revive: o carimbo
      // novo (guardadoEm) é posterior ao tombstone da mesma OT.
      const criadoMs = criadoEmMs(r);
      return criadoMs !== null && tombstones.some((t) =>
        t.numeroOT && t.numeroOT === normOT(r?.ot || r?.numeroOT) &&
        criadoMs > (Date.parse(t.apagadoEm || '') || 0));
    });
  }
  return saida;
}
