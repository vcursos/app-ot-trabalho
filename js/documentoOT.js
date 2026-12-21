// Funções puras dos documentos (Relatório e PDF mensal): unir prints
// guardados com equipamentos/materiais da ordem e resumir dias especiais.
(function (global) {
  'use strict';

  function normOT(valor) {
    return String(valor || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  }

  function limparEquipamento(item) {
    var bruto = item && typeof item === 'object' ? (item.serial || item.mac || '') : item;
    return String(bruto || '')
      .replace(/^(Router|Deco|Mesh|Chip)\s*[—-]\s*/i, '')
      .replace(/\s*\(\d+\)\s*$/, '')
      .trim();
  }

  function listaTexto(valor) {
    if (Array.isArray(valor)) return valor;
    return String(valor || '').split('\n');
  }

  function unirEquipamentos() {
    var vistos = {};
    var saida = [];
    Array.prototype.forEach.call(arguments, function (fonte) {
      listaTexto(fonte).forEach(function (item) {
        var serial = limparEquipamento(item);
        if (!serial || serial === '—' || vistos[serial.toUpperCase()]) return;
        vistos[serial.toUpperCase()] = true;
        saida.push(serial);
      });
    });
    return saida;
  }

  function nomeMaterial(item) {
    var nome = item && typeof item === 'object' ? (item.nome || item.descricao || item.codigo || '') : item;
    nome = String(nome || '').trim();
    var qtd = item && typeof item === 'object' ? (parseFloat(item.quantidade) || 0) : 0;
    if (!qtd) qtd = parseInt((nome.match(/\((\d+)\)\s*$/) || [])[1] || '1', 10);
    nome = nome.replace(/\s*\(\d+\)\s*$/, '').trim();
    if (!nome || nome === '—') return '';
    return qtd > 1 ? nome + ' (' + qtd + ')' : nome;
  }

  function chaveMaterial(nome) {
    var codigo = String(nome || '').match(/^\d{5,7}\b/);
    return codigo ? codigo[0] : String(nome || '').replace(/\s*\(\d+\)\s*$/, '').trim().toLowerCase();
  }

  function unirMateriais() {
    var vistos = {};
    var saida = [];
    Array.prototype.forEach.call(arguments, function (fonte) {
      listaTexto(fonte).forEach(function (item) {
        var nome = nomeMaterial(item);
        var chave = chaveMaterial(nome);
        if (!nome || !chave || vistos[chave]) return;
        vistos[chave] = true;
        saida.push(nome);
      });
    });
    return saida;
  }

  function dataBR(valor) {
    var texto = String(valor || '');
    var br = texto.match(/(\d{2})\/(\d{2})\/(\d{4})/);
    if (br) return br[1] + '/' + br[2] + '/' + br[3];
    var iso = texto.match(/(\d{4})-(\d{2})-(\d{2})/);
    return iso ? iso[3] + '/' + iso[2] + '/' + iso[1] : texto;
  }

  function dataISO(valor) {
    var texto = String(valor || '');
    var iso = texto.match(/(\d{4})-(\d{2})-(\d{2})/);
    if (iso) return iso[1] + '-' + iso[2] + '-' + iso[3];
    var br = texto.match(/(\d{2})\/(\d{2})\/(\d{4})/);
    return br ? br[3] + '-' + br[2] + '-' + br[1] : '';
  }

  // Linhas do documento do Relatório: a base continua sendo os prints
  // guardados/prévia (não inventa ordens), mas cada linha é completada com
  // equipamentos e materiais que estejam na ordem correspondente.
  function unirLinhasDocumento(guardados, atuais, ordens) {
    var porOT = {};
    var ordemChaves = [];
    function garantir(ot) {
      var chave = normOT(ot);
      if (!chave) return null;
      if (!porOT[chave]) {
        porOT[chave] = {
          dataPrint: '', dataOrdem: '', ot: String(ot || ''), tipo: '',
          equipamentosLista: [], materiaisLista: [], equipamentosCategorias: {}, ordem: null
        };
        ordemChaves.push(chave);
      }
      return porOT[chave];
    }
    (guardados || []).concat(atuais || []).forEach(function (r) {
      if (!r) return;
      var linha = garantir(r.ot || r.numeroOT);
      if (!linha) return;
      if (r.dataPrint) linha.dataPrint = dataBR(r.dataPrint);
      if (r.dataOrdem) linha.dataOrdem = dataBR(r.dataOrdem);
      if (r.tipo) linha.tipo = r.tipo;
      linha.equipamentosLista = unirEquipamentos(linha.equipamentosLista, r.equipamentos);
      linha.materiaisLista = unirMateriais(linha.materiaisLista, r.materiais);
      Object.assign(linha.equipamentosCategorias, r.equipamentosCategorias || {});
    });
    (ordens || []).forEach(function (ot) {
      if (!ot) return;
      var linha = porOT[normOT(ot.numeroOT || ot.ot)];
      if (!linha) return;
      linha.ordem = ot;
      if (!linha.dataOrdem && ot.data) linha.dataOrdem = dataBR(ot.data);
      if (!linha.tipo) linha.tipo = ot.tipoTrabalho || ot.tipoServico || ot.tipo || '';
      linha.equipamentosLista = unirEquipamentos(
        linha.equipamentosLista, ot.equipamentos, ot.macEquipamento ? [ot.macEquipamento] : []);
      linha.materiaisLista = unirMateriais(linha.materiaisLista, ot.materiaisUsados);
      Object.assign(linha.equipamentosCategorias, ot.equipamentosCategorias || {});
    });
    return ordemChaves.map(function (chave) {
      var linha = porOT[chave];
      return {
        dataPrint: linha.dataPrint,
        dataOrdem: linha.dataOrdem,
        ot: linha.ot,
        tipo: linha.tipo,
        equipamentos: linha.equipamentosLista.join('\n') || '—',
        materiais: linha.materiaisLista.join('\n') || '—',
        equipamentosLista: linha.equipamentosLista,
        materiaisLista: linha.materiaisLista,
        equipamentosCategorias: linha.equipamentosCategorias,
        ordem: linha.ordem
      };
    });
  }

  function equipamentoDoAdicional(ot, adicional) {
    if (!ot || !adicional) return '';
    var nome = String(adicional.nome || adicional.descricao || adicional.tipologia || adicional || '').toLowerCase();
    var valor = typeof adicional === 'object' ? (parseFloat(adicional.valor) || 0) : 0;
    var categoria = '';
    if (/stb|deco|4k|infinit[oy]|android|kaon|caid/.test(nome) || Math.abs(valor - 6.5) < 0.001) categoria = 'Deco';
    else if (/mesh|repetidor|repetido|extens/.test(nome)) categoria = 'Mesh';
    else if (/router|\bont\b|\bonu\b|livebox|arcadyan/.test(nome)) categoria = 'Router';
    else if (/chip|tarjeta|sim/.test(nome)) categoria = 'Chip';
    if (!categoria) return '';
    var categorias = ot.equipamentosCategorias || {};
    return unirEquipamentos(ot.equipamentos).filter(function (serial) {
      return categorias[serial] === categoria;
    }).join(', ');
  }

  // Sábados, domingos, festivos (e bônus) trabalhados no período.
  // Plus: valor já aplicado na OT; se não estiver aplicado, o registado no
  // dia; por fim o configurado em multiplicadores. Nunca inventa festivo:
  // festivo vem da flag da OT ou de premiosFestivosPorDia.
  function resumoDiasEspeciais(ots, premiosPorDia, multiplicadores) {
    var mult = multiplicadores || {};
    var dias = {};
    (ots || []).forEach(function (ot) {
      if (!ot) return;
      var iso = dataISO(ot.dataISO || ot.data || ot.dataOrdem || ot.dataPrint);
      if (!iso) return;
      var diaSemana = new Date(iso + 'T12:00:00').getDay();
      var festivo = ot.otFestivo === true || !!((premiosPorDia || {})[iso] &&
        (parseFloat(premiosPorDia[iso].valor) || 0) > 0);
      var bonus = ot.otPremioFestivo === true || (parseFloat(ot.premioFestivoAplicado) || 0) > 0;
      var sabado = diaSemana === 6 || ot.otSabado === true;
      var domingo = diaSemana === 0 || ot.otDomingo === true;
      if (!sabado && !domingo && !festivo && !bonus) return;
      if (!dias[iso]) {
        dias[iso] = {
          dataISO: iso, data: dataBR(iso), ordens: 0, sabado: false, domingo: false,
          festivo: false, bonus: false, plusAplicado: 0
        };
      }
      var dia = dias[iso];
      dia.ordens++;
      dia.sabado = dia.sabado || sabado;
      dia.domingo = dia.domingo || domingo;
      dia.festivo = dia.festivo || festivo;
      dia.bonus = dia.bonus || bonus;
      var aplicado = (parseFloat(ot.premioSabadoAplicado) || 0) +
        (parseFloat(ot.premioDomingoAplicado) || 0) +
        (parseFloat(ot.premioFestivoAplicado) || 0);
      if (aplicado > dia.plusAplicado) dia.plusAplicado = aplicado;
    });
    var lista = Object.keys(dias).sort().map(function (iso) {
      var dia = dias[iso];
      var tipos = [];
      if (dia.sabado) tipos.push('Sábado');
      if (dia.domingo) tipos.push('Domingo');
      if (dia.festivo) tipos.push('Festivo');
      if (dia.bonus && !dia.festivo) tipos.push('Bônus');
      var plus = dia.plusAplicado;
      if (!(plus > 0)) plus = parseFloat(((premiosPorDia || {})[iso] || {}).valor) || 0;
      if (!(plus > 0)) {
        if (dia.sabado) plus += parseFloat(mult.premioSabado) || 0;
        if (dia.domingo) plus += parseFloat(mult.premioDomingo) || 0;
        if (dia.festivo || dia.bonus) plus += parseFloat(mult.premioFestivo) || 0;
      }
      return {
        dataISO: iso, data: dia.data, tipo: tipos.join(' + '), ordens: dia.ordens, plus: plus
      };
    });
    return {
      dias: lista,
      totalPlus: lista.reduce(function (soma, dia) { return soma + dia.plus; }, 0)
    };
  }

  var api = {
    normOT: normOT,
    limparEquipamento: limparEquipamento,
    unirEquipamentos: unirEquipamentos,
    unirMateriais: unirMateriais,
    unirLinhasDocumento: unirLinhasDocumento,
    equipamentoDoAdicional: equipamentoDoAdicional,
    resumoDiasEspeciais: resumoDiasEspeciais,
    dataBR: dataBR,
    dataISO: dataISO
  };
  global.DocumentoOT = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
