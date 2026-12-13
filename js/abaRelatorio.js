// Aba Relatório: enviar prints das OTs fechadas, subir para o Drive do
// técnico, ler os dados e montar o relatório de controle dentro do app.
(function () {
  'use strict';

  var driveToken = null;
  function tokenDrive() { driveToken = sessionStorage.getItem('driveToken') || driveToken; return driveToken; }
  var pastaId = null;
  var registos = [];

  function el(id) { return document.getElementById(id); }
  function estado(id, txt, erro) {
    var e = el(id); if (!e) return;
    e.textContent = txt;
    e.style.color = erro ? '#b3261e' : '';
  }

  // ---------- Interface da aba ----------
  function criarAba() {
    var tabs = document.querySelector('.tabs');
    if (!tabs || el('tab-btn-relatorio')) return;

    var btn = document.createElement('button');
    btn.id = 'tab-btn-relatorio';
    btn.className = 'tab-button';
    btn.type = 'button';
    btn.textContent = '📸 Relatório';
    btn.addEventListener('click', mostrarRelatorio);
    tabs.appendChild(btn);

    var aba = document.createElement('div');
    aba.id = 'aba-relatorio';
    aba.className = 'tab-content';
    aba.innerHTML =
      '<section class="table-section">' +
      '<h2>📸 Relatório — enviar prints das OTs</h2>' +
      '<p>Envia os prints da OT fechada e dos materiais. Eles sobem para a pasta ' +
      '<strong>OTs - prints</strong> no teu Google Drive, o app lê os dados e monta o relatório. ' +
      'No fim do mês podes apagar os prints da pasta para renovar.</p>' +
      '<p><button id="relBtnDrive" type="button" class="btn-secondary">🔐 Ligar Google Drive</button></p>' +
      '<p id="relEstadoDrive">Drive ainda não ligado.</p>' +
      '<h3>1. Escolher prints</h3>' +
      '<p>Seleciona os prints na ordem: OT, materiais, OT, materiais…</p>' +
      '<label for="relFicheiros" style="display:block;border:3px dashed #f97316;border-radius:14px;padding:28px 12px;text-align:center;font-size:20px;font-weight:700;cursor:pointer;background:#fff7ed">📸 Tocar para escolher os prints</label>' +
      '<input id="relFicheiros" type="file" accept="image/*" multiple style="width:100%;padding:14px 0;font-size:16px">' +
      '<p><button id="relBtnProcessar" type="button" style="width:100%;padding:18px;font-size:20px;font-weight:700;border-radius:12px">📤 Enviar e ler prints</button></p>' +
      '<p id="relEstado"></p>' +
      '<h3>2. Conferir e guardar</h3>' +
      '<p>Confere os dados lidos. Podes tocar numa célula para corrigir antes de guardar.</p>' +
      '<div class="table-responsive"><table><thead><tr>' +
      '<th>Data do print</th><th>Data na ordem</th><th>Nº OT</th><th>Tipo</th>' +
      '<th>Equipamentos (serial)</th><th>Materiais instalados</th>' +
      '</tr></thead><tbody id="relLinhas">' +
      '<tr><td colspan="6">Ainda sem prints lidos.</td></tr>' +
      '</tbody></table></div>' +
      '<p><button id="relBtnGuardar" type="button">Guardar no relatório</button> ' +
      '<button id="relBtnCsv" type="button" class="btn-secondary">📊 Baixar Excel</button> ' +
      '<button id="relBtnPdf" type="button" class="btn-secondary">📄 Baixar PDF</button></p>' +
      '<p id="relEstadoGuardar"></p>' +
      '<h3>3. Fim do mês</h3>' +
      '<p>Apaga os prints da pasta OTs - prints no Drive. O relatório guardado fica.</p>' +
      '<p><button id="relBtnApagar" type="button" class="btn-secondary">Apagar prints do Drive</button></p>' +
      '<p id="relEstadoApagar"></p>' +
      '</section>';

    var primeira = document.querySelector('.tab-content');
    if (primeira && primeira.parentNode) primeira.parentNode.appendChild(aba);
    else document.body.appendChild(aba);

    el('relBtnDrive').addEventListener('click', ligarDrive);
    el('relBtnProcessar').addEventListener('click', processar);
    el('relBtnGuardar').addEventListener('click', guardar);
    el('relBtnCsv').addEventListener('click', baixarCsv);
    el('relBtnPdf').addEventListener('click', baixarPdf);
    el('relBtnApagar').addEventListener('click', apagarPrints);
    verificarDrive(); window._ivDrive = setInterval(verificarDrive, 3000);
  }

  function mostrarRelatorio() {
    document.querySelectorAll('.tab-content').forEach(function (c) { c.classList.remove('active'); });
    document.querySelectorAll('.tab-button').forEach(function (b) { b.classList.remove('active'); });
    el('aba-relatorio').classList.add('active');
    el('tab-btn-relatorio').classList.add('active');
  }

  // ---------- Google Drive ----------
  function driveFetch(url, opcoes) {
    opcoes = opcoes || {};
    opcoes.headers = Object.assign({ Authorization: 'Bearer ' + driveToken }, opcoes.headers || {});
    return fetch(url, opcoes).then(function (r) {
      if (!r.ok) return r.text().then(function (txt) {
        var msg = txt;
        try { msg = JSON.parse(txt).error.message || txt; } catch (e) {}
        throw new Error('Drive ' + r.status + ': ' + msg);
      });
      return r;
    });
  }

  var _pastaPromise = null;
  function garantirPasta() {
    if (pastaId) return Promise.resolve(pastaId);
    if (_pastaPromise) return _pastaPromise;
    var q = encodeURIComponent("name='OTs - prints' and mimeType='application/vnd.google-apps.folder' and trashed=false");
    _pastaPromise = driveFetch('https://www.googleapis.com/drive/v3/files?q=' + q + '&fields=files(id,name,createdTime)&orderBy=createdTime')
      .then(function (r) { return r.json(); })
      .then(function (lista) {
        var pastas = lista.files || [];
        if (pastas.length) {
          pastaId = pastas[0].id;
          localStorage.setItem('drivePastaPrintsId', pastaId);
          // Apagar pastas duplicadas vazias, ficar só com a primeira
          return pastas.slice(1).reduce(function (p, extra) {
            return p.then(function () {
              var q2 = encodeURIComponent("'" + extra.id + "' in parents and trashed=false");
              return driveFetch('https://www.googleapis.com/drive/v3/files?q=' + q2 + '&fields=files(id)')
                .then(function (r) { return r.json(); })
                .then(function (dentro) {
                  if (!dentro.files || !dentro.files.length)
                    return driveFetch('https://www.googleapis.com/drive/v3/files/' + extra.id, { method: 'DELETE' });
                }).catch(function () {});
            });
          }, Promise.resolve()).then(function () { return pastaId; });
        }
        return driveFetch('https://www.googleapis.com/drive/v3/files', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: 'OTs - prints', mimeType: 'application/vnd.google-apps.folder' })
        }).then(function (r) { return r.json(); })
          .then(function (criada) {
            pastaId = criada.id;
            localStorage.setItem('drivePastaPrintsId', pastaId);
            return pastaId;
          });
      })
      .then(function (id) { _pastaPromise = null; return id; })
      .catch(function (e) { _pastaPromise = null; throw e; });
    return _pastaPromise;
  }

  function verificarDrive() {
    var btn = el('relBtnDrive'); if (!btn) return;
    if (!tokenDrive() && localStorage.getItem('__syncSessionUid')) {
      btn.disabled = false;
      btn.textContent = '🔐 Ligar Google Drive';
      estado('relEstadoDrive', 'Estás ligado com Gmail. Toca em Ligar Google Drive uma vez para criar a pasta OTs - prints.');
      return;
    }
    if (tokenDrive()) {
      btn.textContent = '✅ Drive ligado';
      btn.disabled = true;
      estado('relEstadoDrive', 'Drive ligado com o teu login Google. A criar/verificar a pasta OTs - prints…');
      garantirPasta().then(function () {
        estado('relEstadoDrive', 'Drive ligado. Pasta OTs - prints pronta no teu Drive.');
      }).catch(function (e) {
        clearInterval(window._ivDrive);
        sessionStorage.removeItem('driveToken'); driveToken = null; pastaId = null;
        estado('relEstadoDrive', 'Não consegui criar a pasta: ' + e.message, true);
        btn.disabled = false; btn.textContent = '🔐 Ligar Google Drive';
      });
    }
  }

  function ligarDrive() {
    Promise.all([
      import('https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js'),
      import('https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js')
    ]).then(function (mods) {
      var firebaseConfig = {
        apiKey: 'AIzaSyDrXDix0uoEX6Cw9REZrNY3gMQgBlCLfYQ',
        authDomain: 'ottrabalho-34c3f.firebaseapp.com',
        projectId: 'ottrabalho-34c3f',
        storageBucket: 'ottrabalho-34c3f.firebasestorage.app',
        messagingSenderId: '415192260216',
        appId: '1:415192260216:web:1624289493c64f7b17d78d'
      };
      var app;
      try { app = mods[0].initializeApp(firebaseConfig); }
      catch (e) { app = mods[0].getApp(); }
      var provider = new mods[1].GoogleAuthProvider();
      provider.addScope('https://www.googleapis.com/auth/drive.file');
      return mods[1].signInWithPopup(mods[1].getAuth(app), provider)
        .then(function (res) {
          driveToken = mods[1].GoogleAuthProvider.credentialFromResult(res).accessToken;
          sessionStorage.setItem('driveToken', driveToken);
          return garantirPasta();
        });
    }).then(function () {
      estado('relEstadoDrive', 'Drive ligado. Pasta OTs - prints pronta.');
    }).catch(function (e) {
      estado('relEstadoDrive', 'Não foi possível ligar o Drive: ' + e.message, true);
    });
  }

  function subirParaDrive(ficheiro) {
    return garantirPasta().then(function (id) {
      var form = new FormData();
      form.append('metadata', new Blob([JSON.stringify({ name: ficheiro.name, parents: [id] })], { type: 'application/json' }));
      form.append('file', ficheiro);
      return driveFetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart', { method: 'POST', body: form });
    });
  }

  function apagarPrints() {
    if (!tokenDrive()) return estado('relEstadoApagar', 'Liga primeiro o Google Drive.', true);
    if (!confirm('Apagar todos os prints da pasta OTs - prints?')) return;
    garantirPasta().then(function (id) {
      var q = encodeURIComponent("'" + id + "' in parents and trashed=false");
      return driveFetch('https://www.googleapis.com/drive/v3/files?q=' + q + '&fields=files(id,name)&pageSize=1000')
        .then(function (r) { return r.json(); });
    }).then(function (lista) {
      var ficheiros = lista.files || [];
      return ficheiros.reduce(function (p, f) {
        return p.then(function () {
          return driveFetch('https://www.googleapis.com/drive/v3/files/' + f.id, { method: 'DELETE' });
        });
      }, Promise.resolve()).then(function () { return ficheiros.length; });
    }).then(function (n) {
      estado('relEstadoApagar', 'Prints apagados: ' + n + '. Pasta renovada.');
    }).catch(function (e) {
      estado('relEstadoApagar', 'Erro ao apagar: ' + e.message, true);
    });
  }

  // ---------- Leitura dos prints (regras do controle) ----------
  var TITULOS = [
    [/ORANGE\s+VISITAS/i, 'Avaria'], [/ORANGE\s+ACTUACIONES/i, 'Instalação'],
    [/M[ÁA]SM[ÓO]VIL\s+[ÓO]RDENES/i, 'Instalação'], [/M[ÁA]SM[ÓO]VIL\s+AVER[ÍI]A/i, 'Avaria'],
    [/TELECABLE\s+[ÓO]RDENES/i, 'Instalação'], [/TELECABLE\s+AVER[ÍI]A/i, 'Avaria']
  ];

  function categoriaEquipamento(nome) {
    var n = nome.toLowerCase();
    if (/mando|control remoto/.test(n)) return null; // mando vai para materiais
    if (/extensi[óo]n wifi|repetidor|mesh/.test(n)) return 'Mesh';
    if (/tarjeta|sim\s*4g|mm\s*b2c/.test(n)) return 'Chip';
    if (/\bstb\b|deco|4k|android|kaon/.test(n)) return 'Deco';
    if (/router|\bont\b|\bonu\b|arcadyan|livebox|neba/.test(n)) return 'Router';
    return null;
  }

  function extrairOT(texto) {
    var tipo = '';
    for (var i = 0; i < TITULOS.length; i++) {
      if (TITULOS[i][0].test(texto)) { tipo = TITULOS[i][1]; break; }
    }
    var otM = texto.match(/\b(?:WD|MYSIM|MFTTH|FTTH)[\s_\-]*\d+\b/i) || texto.match(/\b\d{6,}\s*\.-\s*\d+\b/) || texto.match(/\b\d{7,}\b/);
    var ot = otM ? otM[0].replace(/\s+/g, '').replace(/^(WD|MYSIM)(?=\d)/i, '$1_').toUpperCase() : '';
    var cita = texto.match(/cita[^0-9]{0,40}(\d{2})[\/-](\d{2})[\/-](\d{4})/i);
    var qualquer = texto.match(/(\d{2})[\/-](\d{2})[\/-](\d{4})/);
    var m = cita || qualquer;
    return { ot: ot, tipo: tipo, dataOrdem: m ? m[1] + '/' + m[2] + '/' + m[3] : '' };
  }

  function extrairMateriais(texto) {
    var equipamentos = [], materiais = [];
    var linhas = texto.split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
    for (var i = 0; i < linhas.length; i++) {
      var linha = linhas[i];
      if (/^aviso/i.test(linha)) break; // equipamento autorizado não conta
      var qtd = (linha.match(/\((\d+)\)\s*$/) || [])[1] || '1';
      var cat = categoriaEquipamento(linha);
      var serial = ((linhas[i + 1] || '').match(/\b[A-Z]{2,}[A-Z0-9]{6,}\b/) || [])[0] || '';
      if (cat && serial) { equipamentos.push(cat + ' — ' + serial + ' (' + qtd + ')'); i++; }
      else if (/^\d{5,}\b/.test(linha) || /mando|control remoto/i.test(linha)) materiais.push(linha);
    }
    return { equipamentos: equipamentos, materiais: materiais };
  }

  function dataPrint(ficheiro) {
    var d = new Date(ficheiro.lastModified || Date.now());
    function p(n) { return String(n).padStart(2, '0'); }
    return p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear();
  }

  function processar() {
    var ficheiros = Array.prototype.slice.call(el('relFicheiros').files)
      .sort(function (a, b) { return a.name.localeCompare(b.name); });
    if (!ficheiros.length) return estado('relEstado', 'Escolhe primeiro os prints.', true);
    if (!window.Tesseract) return estado('relEstado', 'Leitor de prints ainda a carregar, tenta de novo.', true);
    registos = [];
    var cadeia = Promise.resolve();
    ficheiros.forEach(function (ficheiro, i) {
      cadeia = cadeia.then(function () {
        estado('relEstado', 'A processar print ' + (i + 1) + ' de ' + ficheiros.length + '…');
        var subir = tokenDrive() ? subirParaDrive(ficheiro) : Promise.resolve();
        return subir.then(function () {
          return window.Tesseract.recognize(ficheiro, 'spa');
        }).then(function (res) {
          var texto = (res.data && res.data.text) || '';
          if (!/materiales de la actuaci/i.test(texto)) {
            var dados = extrairOT(texto);
            registos.push({
              dataPrint: dataPrint(ficheiro), dataOrdem: dados.dataOrdem,
              ot: dados.ot, tipo: dados.tipo, equipamentos: [], materiais: []
            });
          } else if (registos.length) {
            var mat = extrairMateriais(texto);
            var ultimo = registos[registos.length - 1];
            ultimo.equipamentos.push.apply(ultimo.equipamentos, mat.equipamentos);
            ultimo.materiais.push.apply(ultimo.materiais, mat.materiais);
          }
        });
      });
    });
    cadeia.then(function () {
      mostrar();
      estado('relEstado', tokenDrive()
        ? 'Prints enviados para o Drive e lidos. Confere abaixo.'
        : 'Prints lidos (Drive não ligado, não subiram). Confere abaixo.');
    }).catch(function (e) { estado('relEstado', 'Erro: ' + e.message, true); });
  }

  function mostrar() {
    el('relLinhas').innerHTML = registos.map(function (r) {
      return '<tr>' + [r.dataPrint, r.dataOrdem, r.ot, r.tipo,
        r.equipamentos.join('\n') || '—', r.materiais.join('\n') || '—']
        .map(function (v) {
          return '<td contenteditable="true" style="white-space:pre-line">' +
            v.replace(/</g, '&lt;') + '</td>';
        }).join('') + '</tr>';
    }).join('') || '<tr><td colspan="6">Ainda sem prints lidos.</td></tr>';
  }

  function lerTabela() {
    return Array.prototype.slice.call(el('relLinhas').querySelectorAll('tr'))
      .map(function (tr) {
        return Array.prototype.slice.call(tr.querySelectorAll('td'))
          .map(function (td) { return td.innerText.trim(); });
      }).filter(function (l) { return l.length === 6; });
  }

  function normOT(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
  function otDuplicada(ot, lista) {
    var n = normOT(ot); if (!n) return false;
    return lista.some(function (o) {
      var m = normOT(o.numeroOT || o.ot);
      if (!m) return false;
      if (m === n) return true;
      return n.length >= 6 && m.length >= 6 && n.slice(0, -1) === m.slice(0, -1);
    });
  }
  function dataISO(br) {
    var m = String(br || '').match(/(\d{2})\/(\d{2})\/(\d{4})/);
    return m ? m[3] + '-' + m[2] + '-' + m[1] : new Date().toISOString().slice(0, 10);
  }
  function debitarAlmoxarifado(materiaisTexto, equipamentosTexto) {
    var estoque = JSON.parse(localStorage.getItem('materiaisEstoque') || '[]');
    if (!estoque.length) return 0;
    var debitados = 0;
    String(materiaisTexto + '\n' + equipamentosTexto).split('\n').forEach(function (linha) {
      var qtd = parseInt((linha.match(/\((\d+)\)\s*$/) || [])[1] || '1', 10);
      var codigo = (linha.match(/^\d{5,}/) || [])[0] || '';
      var item = estoque.find(function (e) {
        var nome = String(e.nome || '').toLowerCase();
        return (codigo && nome.indexOf(codigo) >= 0) ||
          (nome.length > 3 && linha.toLowerCase().indexOf(nome) >= 0);
      });
      if (item) { item.quantidade = Math.max(0, (item.quantidade || 0) - qtd); debitados++; }
    });
    if (debitados) localStorage.setItem('materiaisEstoque', JSON.stringify(estoque));
    return debitados;
  }


  function materiaisObjetos(texto) {
    if (!texto || texto === '—') return [];
    return texto.split('\n').filter(Boolean).map(function (linha) {
      return { nome: linha.replace(/\s*\(\d+\)\s*$/, ''),
        quantidade: parseInt((linha.match(/\((\d+)\)\s*$/) || [])[1] || '1', 10), seriais: [] };
    });
  }
  function unirUnicos(atuais, texto) {
    var lista = Array.isArray(atuais) ? atuais.slice() : [];
    if (texto && texto !== '—') texto.split('\n').forEach(function (item) {
      if (item && lista.indexOf(item) < 0) lista.push(item);
    });
    return lista;
  }
  function unirMateriais(atuais, texto) {
    var lista = Array.isArray(atuais) ? atuais.slice() : [];
    materiaisObjetos(texto).forEach(function (novo) {
      if (!lista.some(function (m) { return (m.nome || m) === novo.nome; })) lista.push(novo);
    });
    return lista;
  }

  function guardar() {
    var linhas = lerTabela();
    if (!linhas.length) return estado('relEstadoGuardar', 'Nada para guardar ainda.', true);
    if (!confirm('Importar estas OTs para o teu controle (aba Ordens de Trabalho)? Depois confirmas o valor do serviço e adicionais em cada uma.')) return;
    var guardados = JSON.parse(localStorage.getItem('controlePrints') || '[]');
    var ordens = JSON.parse(localStorage.getItem('ordensTrabalho') || '[]');
    var importadas = 0, duplicadas = 0, debitados = 0;
    linhas.forEach(function (l) {
      var existente = ordens.find(function (o) { return otDuplicada(l[2], [o]); });
      if (existente) {
        // OT já criada: completa só o que falta (equipamentos/materiais)
        existente.equipamentos = unirUnicos(existente.equipamentos, l[4]);
        existente.materiaisUsados = unirMateriais(existente.materiaisUsados, l[5]);
        existente.observacoes = ((existente.observacoes || '') + ' Equipamentos/materiais do print ' + l[0] + ': ' + l[4] + ' | ' + l[5]).trim();
        duplicadas++; return;
      }
      guardados.push({
        dataPrint: l[0], dataOrdem: l[1], ot: l[2], tipo: l[3],
        equipamentos: l[4], materiais: l[5], guardadoEm: new Date().toISOString()
      });
      ordens.push({
        id: Date.now() + importadas,
        data: dataISO(l[1] || l[0]) + 'T00:00:00',
        numeroOT: l[2] || '-',
        tipoServico: l[3] || '-',
        categoria: '', rede: '', tipologia: '',
        adicional: '', adicionais: [], valorAdicional: 0,
        valorServicoBase: 0, pontosServico: 0, pontosAdicional: 0,
        multiplicador: '', valorMultiplicador: 0,
        equipamentos: l[4] && l[4] !== '—' ? l[4].split('\n') : [],
        materiaisUsados: materiaisObjetos(l[5]),
        tipoTrabalho: l[3] || '-',
        observacoes: 'Importada do print em ' + l[0] + '. Confirmar valor do serviço e adicionais.',
        valorServico: 0, pendenteValor: true, origemPrint: true
      });
      debitados += debitarAlmoxarifado(l[5], l[4]);
      importadas++;
    });
    localStorage.setItem('controlePrints', JSON.stringify(guardados));
    localStorage.setItem('ordensTrabalho', JSON.stringify(ordens));
    estado('relEstadoGuardar',
      'Importadas para Ordens de Trabalho: ' + importadas +
      (duplicadas ? '. Duplicadas ignoradas: ' + duplicadas : '') +
      (debitados ? '. Materiais debitados do almoxarifado: ' + debitados : '') +
      '. A atualizar o app para mostrar em Ordens de Trabalho… depois confirma o valor do serviço e adicionais (estão a zero, pendentes).');
    setTimeout(function () { location.reload(); }, 2500);
  }

  function linhasDocumento() {
    var guardados = JSON.parse(localStorage.getItem('controlePrints') || '[]');
    var atuais = lerTabela().map(function (l) {
      return { dataPrint: l[0], dataOrdem: l[1], ot: l[2], tipo: l[3], equipamentos: l[4], materiais: l[5] };
    });
    return guardados.concat(atuais.filter(function (a) {
      return !guardados.some(function (g) { return normOT(g.ot) === normOT(a.ot) && g.dataPrint === a.dataPrint; });
    }));
  }
  function baixarPdf() {
    var linhas = linhasDocumento();
    if (!linhas.length) return estado('relEstadoGuardar', 'Ainda não há OTs lidas para gerar o PDF.', true);
    if (!window.jspdf) return estado('relEstadoGuardar', 'Gerador de PDF ainda a carregar, tenta de novo.', true);
    var doc = new window.jspdf.jsPDF({ orientation: 'landscape' });
    doc.setFontSize(16);
    doc.text('Controle de OTs fechadas', 14, 16);
    doc.autoTable({
      startY: 22,
      head: [['Data do print', 'Data na ordem', 'Nº OT', 'Tipo', 'Equipamentos (serial)', 'Materiais instalados']],
      body: linhas.map(function (r) {
        return [r.dataPrint, r.dataOrdem, r.ot, r.tipo, r.equipamentos, r.materiais];
      }),
      styles: { fontSize: 9, cellPadding: 3 },
      headStyles: { fillColor: [249, 115, 22] }
    });
    doc.save('controle-ots-fechadas.pdf');
  }

  function baixarCsv() {
    var guardados = JSON.parse(localStorage.getItem('controlePrints') || '[]');
    var atuais = lerTabela().map(function (l) {
      return { dataPrint: l[0], dataOrdem: l[1], ot: l[2], tipo: l[3], equipamentos: l[4], materiais: l[5] };
    });
    var linhas = guardados.concat(atuais.filter(function (a) {
      return !guardados.some(function (g) { return normOT(g.ot) === normOT(a.ot) && g.dataPrint === a.dataPrint; });
    }));
    if (!linhas.length) return estado('relEstadoGuardar', 'Ainda não há OTs lidas para gerar o documento.', true);
    function esc(v) { return String(v || '—').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\n/g, '<br>'); }
    var html = '<html xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="UTF-8">' +
      '<style>table{border-collapse:collapse;font-family:Calibri,Arial}th{background:#f97316;color:#fff;padding:8px;border:1px solid #999}td{padding:8px;border:1px solid #999;vertical-align:top}h2{font-family:Calibri,Arial}</style></head><body>' +
      '<h2>Controle de OTs fechadas</h2><table><thead><tr>' +
      '<th>Data do print (fechamento)</th><th>Data na ordem</th><th>Nº OT</th><th>Tipo</th>' +
      '<th>Equipamentos (serial)</th><th>Materiais instalados</th></tr></thead><tbody>' +
      linhas.map(function (r) {
        return '<tr><td>' + esc(r.dataPrint) + '</td><td>' + esc(r.dataOrdem) + '</td><td>' + esc(r.ot) +
          '</td><td>' + esc(r.tipo) + '</td><td>' + esc(r.equipamentos) + '</td><td>' + esc(r.materiais) + '</td></tr>';
      }).join('') + '</tbody></table></body></html>';
    var blob = new Blob(['\ufeff' + html], { type: 'application/vnd.ms-excel;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'controle-ots-fechadas.xls';
    a.click();
    URL.revokeObjectURL(a.href);
  }

  document.addEventListener('submit', function (ev) {
    var btn = el('btnSalvarOuAtualizarOT');
    if (!btn || !/registrar/i.test(btn.textContent)) return;
    var numero = (el('numeroOT') || {}).value || '';
    var valor = parseFloat(String((el('valorTotal') || {}).value || '0').replace(',', '.')) || 0;
    var ordens = JSON.parse(localStorage.getItem('ordensTrabalho') || '[]');
    if (numero && otDuplicada(numero, ordens)) {
      ev.preventDefault(); ev.stopImmediatePropagation();
      alert('OT duplicada: já existe uma ordem com este número (ou igual mudando só o último dígito). Não foi registada.');
      return;
    }
    if (valor <= 0) {
      ev.preventDefault(); ev.stopImmediatePropagation();
      alert('Valor do serviço a zero. Confirma o valor antes de registar a OT.');
    }
  }, true);

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', criarAba);
  else criarAba();
})();
