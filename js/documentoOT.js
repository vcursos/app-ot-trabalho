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

  // Nome resumido do material só para apresentação no PDF/Excel (pedido do
  // Luís em 2026-12-21). Não altera o nome guardado nem o almoxarifado.
  // Cabos mantêm tipo + metragem; tarjeta mantém a marca; o resto fica só
  // com a palavra principal. Desconhecido mantém o nome original.
  function normalizarNome(nome) {
    return String(nome || '').toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }

  function formatarMetragem(valor) {
    var numero = parseFloat(String(valor).replace(',', '.'));
    if (!(numero > 0)) return '';
    var texto = (Math.round(numero * 100) / 100).toString().replace('.', ',');
    return texto + 'm';
  }

  function metragemDoNome(nomeNorm) {
    var m = nomeNorm.match(/(\d+(?:[.,]\d+)?)\s*(?:metros?|mts?|m)\b/);
    return m ? formatarMetragem(m[1]) : '';
  }

  // Devolve { texto, consumiuQuantidade } ou null se não houver resumo.
  function resumirMaterial(nome, quantidade, unidade) {
    var n = normalizarNome(nome);
    var qtd = parseFloat(quantidade) || 0;
    var unidadeNorm = normalizarNome(unidade).trim();

    // Tarjeta + marca (antes de qualquer palavra genérica).
    if (/\btarjeta\b|\bsim\b|mm\s*b2c/.test(n)) {
      var marca = '';
      if (/pepephone/.test(n)) marca = 'Pepephone';
      else if (/telecable/.test(n)) marca = 'Telecable';
      else if (/yoigo/.test(n)) marca = 'Yoigo';
      else if (/mas\s*movil|\bmm\b/.test(n)) marca = 'MásMóvil';
      return { texto: marca ? 'Tarjeta ' + marca : 'Tarjeta', consumiuQuantidade: false };
    }

    // Mando é material mesmo que a descrição diga "Deco 4K"; roseta e
    // retenedor ganham de palavras de cabo genéricas ("roseta interior").
    if (/\bmando\b|control remoto/.test(n)) return { texto: 'Mando', consumiuQuantidade: false };
    if (/\broseta\b/.test(n)) return { texto: 'Roseta', consumiuQuantidade: false };
    if (/\bretenedor\b|\bretentor\b/.test(n)) return { texto: 'Retenedor', consumiuQuantidade: false };

    // Cabos/acometidas: tipo + metragem. "Acometida Prodigy" é Prodigy.
    // ZTE só é cabo com contexto de cabo/acometida/metragem (ou nome só
    // "ZTE"); "ONT ZTE F6640" é equipamento e cai no Router abaixo.
    var tipoCabo = '';
    if (/\bprodigy\b/.test(n)) tipoCabo = 'Prodigy';
    else if (/\bzte\b/.test(n) && !/\b(ont|onu|router|livebox|arcadyan)\b/.test(n) &&
      (metragemDoNome(n) || /\b(cabo|cable|fibra|acometidas?)\b/.test(n) ||
       n.replace(/^\d{5,7}\s*[-—]?\s*/, '').trim() === 'zte')) {
      tipoCabo = 'ZTE';
    }
    else if (/\binterior\b/.test(n) &&
      (metragemDoNome(n) || /\b(cabo|cable|fibra|acometida)\b/.test(n) || n.replace(/^\d{5,7}\s*[-—]?\s*/, '').trim() === 'interior')) {
      tipoCabo = 'Interior';
    } else if (/\bacometidas?\b/.test(n)) tipoCabo = 'Acometidas';
    if (tipoCabo) {
      var metragem = metragemDoNome(n);
      var consumiu = false;
      if (!metragem && qtd > 1 &&
          (/^(m|metro|metros|mts?)$/.test(unidadeNorm) || qtd >= 5)) {
        // Sem metragem no nome, a quantidade de um cabo é a metragem
        // (unidade em metros, ou valor alto demais para ser unidades).
        metragem = formatarMetragem(qtd);
        consumiu = !!metragem;
      }
      return {
        texto: metragem ? tipoCabo + ' ' + metragem : tipoCabo,
        consumiuQuantidade: consumiu
      };
    }

    if (/equipo\s+extension|extension\s+wifi|\bextensor\b|\brepetidor\b|\brepetido\b|\bmesh\b/.test(n)) {
      return { texto: 'Mesh', consumiuQuantidade: false };
    }
    if (/\bkaon\b|\bdeco\b|\bstb\b|\bandroid\b|infinit[oy]|\bcaid\b/.test(n)) {
      return { texto: 'Deco', consumiuQuantidade: false };
    }
    if (/\bont\b|\bonu\b|\brouter\b|\blivebox\b|\barcadyan\b/.test(n)) {
      return { texto: 'Router', consumiuQuantidade: false };
    }
    return null;
  }

  function registroMaterial(item) {
    var nome = item && typeof item === 'object' ? (item.nome || item.descricao || item.codigo || '') : item;
    nome = String(nome || '').trim();
    var qtd = item && typeof item === 'object' ? (parseFloat(item.quantidade) || 0) : 0;
    if (!qtd) qtd = parseFloat(((nome.match(/\((\d+(?:[.,]\d+)?)\)\s*$/) || [])[1] || '1').replace(',', '.'));
    nome = nome.replace(/\s*\(\d+(?:[.,]\d+)?\)\s*$/, '').trim();
    if (!nome || nome === '—') return null;
    var unidade = item && typeof item === 'object' ? (item.unidade || '') : '';
    var resumo = resumirMaterial(nome, qtd, unidade);
    var texto;
    if (resumo) {
      texto = resumo.texto;
      if (!resumo.consumiuQuantidade && qtd > 1) texto += ' (' + formatarQuantidade(qtd) + ')';
    } else {
      texto = qtd > 1 ? nome + ' (' + formatarQuantidade(qtd) + ')' : nome;
    }
    // Deduplicação pela identidade do registo: mesmo código = mesmo
    // material vindo de duas fontes; sem código, só deduplica se o texto
    // final for idêntico (metragens/quantidades diferentes ficam).
    var codigo = nome.match(/^\d{5,7}\b/);
    return { texto: texto, chave: codigo ? 'cod:' + codigo[0] : 'txt:' + texto.toLowerCase() };
  }

  function formatarQuantidade(qtd) {
    return (Math.round(qtd * 100) / 100).toString().replace('.', ',');
  }

  function nomeMaterial(item) {
    var registro = registroMaterial(item);
    return registro ? registro.texto : '';
  }

  function unirMateriais() {
    var vistos = {};
    var saida = [];
    Array.prototype.forEach.call(arguments, function (fonte) {
      listaTexto(fonte).forEach(function (item) {
        var registro = registroMaterial(item);
        if (!registro || vistos[registro.chave]) return;
        vistos[registro.chave] = true;
        saida.push(registro.texto);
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
          equipamentosLista: [], materiaisLista: [], equipamentosCategorias: {}, ordem: null,
          pagamentoIncerto: false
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
      if (r.pagamentoIncerto === true) linha.pagamentoIncerto = true;
      linha.equipamentosLista = unirEquipamentos(linha.equipamentosLista, r.equipamentos);
      linha.materiaisLista = unirMateriais(linha.materiaisLista, r.materiais);
      Object.assign(linha.equipamentosCategorias, r.equipamentosCategorias || {});
    });
    (ordens || []).forEach(function (ot) {
      if (!ot) return;
      var linha = porOT[normOT(ot.numeroOT || ot.ot)];
      if (!linha) return;
      linha.ordem = ot;
      if (ot.pagamentoIncerto === true) linha.pagamentoIncerto = true;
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
        pagamentoIncerto: linha.pagamentoIncerto === true,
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
      if (!ot || ot.pagamentoIncerto === true) return; // incerta fora do plus/total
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
    resumirMaterial: resumirMaterial,
    nomeMaterial: nomeMaterial,
    unirLinhasDocumento: unirLinhasDocumento,
    equipamentoDoAdicional: equipamentoDoAdicional,
    resumoDiasEspeciais: resumoDiasEspeciais,
    dataBR: dataBR,
    dataISO: dataISO
  };
  global.DocumentoOT = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
