import { Component, ElementRef, OnInit, ViewChild } from '@angular/core';
import { IonicModule } from '@ionic/angular';
import { HttpClient } from '@angular/common/http';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Capacitor } from '@capacitor/core';
import {
  Filesystem,
  Directory
} from '@capacitor/filesystem';
import {
  Chart,
  LineController,
  LineElement,
  PointElement,
  LinearScale,
  CategoryScale,
  Legend,
  Tooltip
} from 'chart.js';

import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

Chart.register(
  LineController,
  LineElement,
  PointElement,
  LinearScale,
  CategoryScale,
  Legend,
  Tooltip
);

interface TesteBasalRelatorio {
  cd_tipo: number;
  media_bpm: number | null;
}

interface BatimentoElevadoRelatorio {
  data: string;
  horario: string;
  batimentos: number;
}

interface ResumoPdfResponse {
  paciente?: string | null;
  cuidador?: string | null;
  dados?: Array<{
    data: string;
    media: number | null;
    maximo: number | null;
    minimo: number | null;
  }>;
  testes_basais?: TesteBasalRelatorio[];
  batimentos_elevados?: BatimentoElevadoRelatorio[];
  total_batimentos_elevados?: number;
  grafico_dia_data?: string;
  grafico_horario?: Array<{
    data: string;
    hora: number;
    media: number | null;
  }>;
}

type AcaoRelatorio = 'download' | 'email';

interface JsPdfComAutoTable extends jsPDF {
  lastAutoTable?: {
    finalY: number;
  };
}

@Component({
  selector: 'app-relatorio',
  templateUrl: './relatorio.page.html',
  styleUrls: ['./relatorio.page.scss'],
  standalone: true,
  imports: [IonicModule, CommonModule, FormsModule]
})
export class RelatorioPage implements OnInit {

  resumoDiario: any[] = [];

  graficoDia: any;
  graficoSemana: any;
  erroCarregamento = '';

  @ViewChild('graficoDiaCanvas') graficoDiaCanvas?: ElementRef<HTMLCanvasElement>;
  @ViewChild('graficoSemanaCanvas') graficoSemanaCanvas?: ElementRef<HTMLCanvasElement>;

  private graficoDiaLabels: any[] = [];
  private graficoDiaMedias: any[] = [];
  private graficoSemanaLabels: any[] = [];
  private graficoSemanaMedias: any[] = [];
  private graficosVisiveis = false;

  cdPaciente: number | null = null;
  enviandoEmail = false;
  modalPeriodoAberto = false;
  dataInicial = '';
  dataFinal = '';
  erroDatas = '';
  acaoRelatorio: AcaoRelatorio = 'download';
  dataHoje = this.obterHojeISO();

  nomePaciente: string = '';
  nomeCuidador: string = '';
  

  constructor(private http: HttpClient) {}

  ngOnInit() {
    this.aplicarTemaSalvo();

    const id = localStorage.getItem('cd_paciente');
    const cdPaciente = Number(id);
    if (Number.isInteger(cdPaciente) && cdPaciente > 0) {
      this.cdPaciente = cdPaciente;
      this.carregarDadosPaciente();
      return;
    }

    const cdCuidador = localStorage.getItem('cd_cuidador');
    if (!cdCuidador) {
      this.erroCarregamento = 'Faça login novamente para carregar os dados do paciente.';
      return;
    }

    this.http.get<any>(
      `https://geriatric-care.onrender.com/paciente-cuidador/${cdCuidador}`
    ).subscribe({
      next: res => {
        const paciente = Array.isArray(res) ? res[0] : res;
        const pacienteId = Number(paciente?.cd_paciente);
        if (!Number.isInteger(pacienteId) || pacienteId <= 0) {
          this.erroCarregamento = 'Não foi possível localizar o paciente deste cuidador.';
          return;
        }

        this.cdPaciente = pacienteId;
        localStorage.setItem('cd_paciente', String(pacienteId));
        this.carregarDadosPaciente();
      },
      error: () => {
        this.erroCarregamento = 'Não foi possível localizar o paciente. Verifique sua conexão e tente novamente.';
      }
    });
  }

  ionViewWillEnter() {
    this.aplicarTemaSalvo();
  }

  ionViewDidEnter() {
    this.graficosVisiveis = true;
    requestAnimationFrame(() => {
      if (!this.graficosVisiveis) return;
      this.criarGraficoDia(this.graficoDiaLabels, this.graficoDiaMedias);
      this.criarGraficoSemana(this.graficoSemanaLabels, this.graficoSemanaMedias);
      this.atualizarTemaGraficos();
    });
  }

  ionViewWillLeave() {
    this.graficosVisiveis = false;
  }

  private carregarDadosPaciente() {
    this.buscarDadosPessoa();
    this.buscarResumoDiario();
    this.buscarGraficoDia();
    this.buscarGraficoSemana();
  }

  private aplicarTemaSalvo() {

  const tema = localStorage.getItem('modoEscuro');

  if (tema === 'true') {
    document.body.classList.add('dark');
  } else {
    document.body.classList.remove('dark');
  }
}

  // =========================
  // PACIENTE
  // =========================
  buscarDadosPessoa() {
    this.http.get<any>(`https://geriatric-care.onrender.com/paciente-info/${this.cdPaciente}`)
      .subscribe(res => {
        const data = Array.isArray(res) ? res[0] : res;
        this.nomePaciente = data?.nm_paciente ?? '-';
        this.nomeCuidador = data?.nm_cuidador ?? '-';
      }, () => {
        this.erroCarregamento = 'Não foi possível carregar os dados do paciente. Verifique sua conexão.';
      });
  }

  buscarResumoDiario() {
    this.http.get<any>(`https://geriatric-care.onrender.com/resumo-diario/${this.cdPaciente}`)
      .subscribe(res => {
        this.resumoDiario = Array.isArray(res) ? res : (res?.data ?? []);
      }, () => {
        this.erroCarregamento = 'Não foi possível carregar o resumo diário. Verifique sua conexão.';
      });
  }

  // =========================
  // TEMA DINÂMICO (IMPORTANTE)
  // =========================
private tema() {
  const dark = document.body.classList.contains('dark');

  return {
    text: dark ? '#ffffff' : '#5a5a5a',   // 👈 melhor legibilidade no claro
    grid: dark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.08)'
  };
}

private atualizarTemaGraficos() {
  const tema = this.tema();

  [this.graficoDia, this.graficoSemana].forEach(grafico => {
    if (!grafico) return;

    for (const eixo of ['x', 'y']) {
      grafico.options.scales[eixo].ticks.color = tema.text;
      grafico.options.scales[eixo].title.color = tema.text;
      grafico.options.scales[eixo].grid.color = tema.grid;
    }

    grafico.update('none');
  });
}

private criarImagemGraficoPDF(
  labels: string[],
  medias: Array<number | null>,
  tituloEixoX: string
): string {
  const canvas = document.createElement('canvas');
  canvas.width = 900;
  canvas.height = 400;

  const graficoPDF = new Chart(canvas, {
    type: 'line',
    data: {
      labels,
      datasets: [{
        data: medias,
        borderColor: '#ff4d4d',
        pointBackgroundColor: '#ff4d4d',
        borderWidth: 2,
        fill: false
      }]
    },
    options: {
      responsive: false,
      animation: false,
      plugins: {
        legend: { display: false }
      },
      scales: {
        x: {
          title: {
            display: true,
            text: tituloEixoX,
            color: '#000000'
          },
          ticks: { color: '#000000' },
          grid: { color: 'rgba(0, 0, 0, 0.12)' }
        },
        y: {
          title: {
            display: true,
            text: 'BPM (Média)',
            color: '#000000'
          },
          ticks: { color: '#000000' },
          grid: { color: 'rgba(0, 0, 0, 0.12)' }
        }
      }
    },
    plugins: [{
      id: 'pdfWhiteBackground',
      beforeDraw(chart) {
        const context = chart.ctx;
        context.save();
        context.globalCompositeOperation = 'destination-over';
        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, chart.width, chart.height);
        context.restore();
      }
    }]
  });

  try {
    return canvas.toDataURL('image/png');
  } finally {
    graficoPDF.destroy();
  }
}

private prepararInicioSecao(
  doc: jsPDF,
  startY: number,
  alturaMinima: number
): number {
  const alturaPagina = doc.internal.pageSize.getHeight();
  const margemInferior = 14;

  if (startY + alturaMinima > alturaPagina - margemInferior) {
    doc.addPage();
    return 20;
  }

  return startY;
}

private adicionarTituloSecao(
  doc: jsPDF,
  titulo: string,
  y: number
): number {
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(titulo, 14, y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  return y + 9;
}

private adicionarTabelaTestesBasais(
  doc: jsPDF,
  testesBasais: TesteBasalRelatorio[],
  startY: number
): number {
  if (testesBasais.length === 0) {
    return startY;
  }

  const tipos: Record<number, string> = {
    1: 'Repouso',
    2: 'Caminhada',
    3: 'Exercício intenso'
  };

  const y = this.prepararInicioSecao(doc, startY, 42);
  const inicioTabela = this.adicionarTituloSecao(
    doc,
    'Resultados dos testes basais',
    y
  );

  autoTable(doc, {
    startY: inicioTabela,
    head: [['Teste basal', 'Média BPM']],
    body: testesBasais.map(teste => [
      tipos[teste.cd_tipo] ?? '-',
      teste.media_bpm ?? '-'
    ]),
    styles: {
      fontSize: 11,
      cellPadding: 4
    },
    headStyles: {
      fillColor: [255, 77, 77],
      textColor: [255, 255, 255],
      fontSize: 12
    },
    pageBreak: 'auto',
    rowPageBreak: 'avoid',
    showHead: 'everyPage'
  });

  return this.ultimaPosicaoTabela(doc) + 10;
}

private ultimaPosicaoTabela(doc: jsPDF): number {
  const ultimaTabela = (doc as JsPdfComAutoTable).lastAutoTable;
  if (!ultimaTabela) {
    throw new Error('Não foi possível determinar a posição final da tabela.');
  }
  return ultimaTabela.finalY;
}

private adicionarTabelaBatimentosElevados(
  doc: jsPDF,
  batimentosElevados: BatimentoElevadoRelatorio[],
  total: number,
  startY: number
): number {
  const y = this.prepararInicioSecao(doc, startY, 52);
  const inicioConteudo = this.adicionarTituloSecao(
    doc,
    'Ocorrências de batimentos acima de 100 BPM',
    y
  );
  doc.text(`Total de registros: ${total}`, 14, inicioConteudo);

  autoTable(doc, {
    startY: inicioConteudo + 5,
    head: [['Data', 'Horário', 'Batimentos (BPM)']],
    body: batimentosElevados.map(registro => [
      registro.data,
      registro.horario,
      registro.batimentos
    ]),
    styles: {
      fontSize: 11,
      cellPadding: 4
    },
    headStyles: {
      fillColor: [255, 77, 77],
      textColor: [255, 255, 255],
      fontSize: 12
    },
    pageBreak: 'auto',
    rowPageBreak: 'avoid',
    showHead: 'everyPage'
  });

  return this.ultimaPosicaoTabela(doc) + 10;
}

private criarDocumentoRelatorio(
  res: ResumoPdfResponse,
  dataInicial: string,
  dataFinal: string
): jsPDF {
  const dados = res.dados ?? [];
  const paciente = res.paciente ?? '-';
  const cuidador = res.cuidador ?? '-';
  const testesBasais = res.testes_basais ?? [];
  const batimentosElevados = res.batimentos_elevados ?? [];
  const totalBatimentosElevados =
    res.total_batimentos_elevados ?? batimentosElevados.length;
  const doc = new jsPDF();

  doc.setFontSize(20);
  doc.text('Relatório BPM', 14, 20);
  const inicioIdentificacao = this.adicionarTituloSecao(
    doc,
    'Identificação do paciente e cuidador',
    32
  );
  doc.setFontSize(12);
  doc.text(`Paciente: ${paciente}`, 14, inicioIdentificacao + 1);
  doc.text(`Cuidador: ${cuidador}`, 14, inicioIdentificacao + 11);
  doc.text(
    `Período: ${this.formatarData(dataInicial)} a ${this.formatarData(dataFinal)}`,
    14,
    inicioIdentificacao + 21
  );

  let y = this.adicionarTabelaTestesBasais(
    doc,
    testesBasais,
    inicioIdentificacao + 33
  );

  y = this.prepararInicioSecao(doc, y, 42);
  const inicioResumoDiario = this.adicionarTituloSecao(
    doc,
    'Resumo diário dos batimentos cardíacos',
    y
  );

  autoTable(doc, {
    startY: inicioResumoDiario,
    head: [['Data', 'Média', 'Máximo', 'Mínimo']],
    body: dados.map(item => [
      item.data ?? '-',
      item.media ?? '-',
      item.maximo ?? '-',
      item.minimo ?? '-'
    ]),
    styles: {
      fontSize: 11,
      cellPadding: 4
    },
    headStyles: {
      fillColor: [255, 77, 77],
      textColor: [255, 255, 255],
      fontSize: 12
    },
    pageBreak: 'auto',
    rowPageBreak: 'avoid',
    showHead: 'everyPage'
  });
  y = this.ultimaPosicaoTabela(doc) + 10;

  y = this.adicionarTabelaBatimentosElevados(
    doc,
    batimentosElevados,
    totalBatimentosElevados,
    y
  );

  const dadosCronologicos = [...dados].reverse();
  const imagemGraficoDia = this.criarImagemGraficoPDF(
    (res.grafico_horario ?? []).map(item => `${String(item.hora).padStart(2, '0')}h`),
    (res.grafico_horario ?? []).map(item => item.media),
    'Hora'
  );
  const imagemGraficoSemana = this.criarImagemGraficoPDF(
    dadosCronologicos.map(item => item.data),
    dadosCronologicos.map(item => item.media),
    'Data'
  );
  y = this.adicionarGraficoPDF(
    doc,
    `Gráfico Diário - ${res.grafico_dia_data ?? '-'}`,
    imagemGraficoDia,
    y
  );
  this.adicionarGraficoPDF(doc, 'Gráfico Semanal', imagemGraficoSemana, y);

  return doc;
}

private adicionarGraficoPDF(
  doc: jsPDF,
  titulo: string,
  imagem: string,
  startY: number
): number {
  const larguraPagina = doc.internal.pageSize.getWidth();
  const alturaPagina = doc.internal.pageSize.getHeight();
  const larguraImagem = larguraPagina - 30;
  const alturaImagem = larguraImagem * (400 / 900);
  const alturaBloco = alturaImagem + 5;
  const margemInferior = 14;
  let y = startY;

  if (y + alturaBloco > alturaPagina - margemInferior) {
    doc.addPage();
    y = 20;
  }

  doc.setFontSize(14);
  doc.text(titulo, 14, y);
  doc.addImage(imagem, 'PNG', 15, y + 5, larguraImagem, alturaImagem);
  return y + alturaBloco + 10;
}

  // =========================
  // GRÁFICO DIA
  // =========================
  buscarGraficoDia() {

    this.http.get<any>(`https://geriatric-care.onrender.com/grafico-dia/${this.cdPaciente}`)
      .subscribe(res => {

        const data = Array.isArray(res) ? res : (res?.data ?? []);

        this.graficoDiaLabels = data.map((x: any) => `${x.hora}h`);
        this.graficoDiaMedias = data.map((x: any) => x.media);
        if (this.graficosVisiveis) {
          this.criarGraficoDia(this.graficoDiaLabels, this.graficoDiaMedias);
        }
      }, () => {
        this.erroCarregamento = 'Não foi possível carregar o gráfico diário. Verifique sua conexão.';
      });
  }

  criarGraficoDia(labels: any[], medias: any[]) {
    const canvas = this.graficoDiaCanvas?.nativeElement;
    if (!canvas) return;

    const t = this.tema();
    this.graficoDia?.destroy();

    this.graficoDia = new Chart(canvas, {
      type: 'line',
      data: {
        labels,
        datasets: [{
          data: medias,
          borderColor: '#ff4d4d',
          pointBackgroundColor: '#ff4d4d',
          borderWidth: 2,
          fill: false
        }]
      },
     options: {
  responsive: true,
  plugins: {
    legend: { display: false },
    tooltip: { enabled: true }
  },
  scales: {
    x: {
      title: {
        display: true,
        text: 'Hora'
      },
      ticks: {
        color: t.text   // ✔ agora dinâmico
      },
      grid: {
        color: t.grid
      }
    },
    y: {
      title: {
        display: true,
        text: 'BPM (Média)'
      },
      ticks: {
        color: t.text   // ✔ agora dinâmico
      },
      grid: {
        color: t.grid
      }
    }
  }
}
    });
  }

  // =========================
  // GRÁFICO SEMANA
  // =========================
  buscarGraficoSemana() {

    this.http.get<any>(`https://geriatric-care.onrender.com/grafico-semana/${this.cdPaciente}`)
      .subscribe(res => {

        const data = Array.isArray(res) ? res : (res?.data ?? []);

        this.graficoSemanaLabels = data.map((x: any) => x.dia);
        this.graficoSemanaMedias = data.map((x: any) => x.media);
        if (this.graficosVisiveis) {
          this.criarGraficoSemana(this.graficoSemanaLabels, this.graficoSemanaMedias);
        }
      }, () => {
        this.erroCarregamento = 'Não foi possível carregar o gráfico semanal. Verifique sua conexão.';
      });
  }

  criarGraficoSemana(labels: any[], medias: any[]) {
    const canvas = this.graficoSemanaCanvas?.nativeElement;
    if (!canvas) return;

    const t = this.tema();
    this.graficoSemana?.destroy();

    this.graficoSemana = new Chart(canvas, {
      type: 'line',
      data: {
        labels,
        datasets: [{
          data: medias,
          borderColor: '#ff4d4d',
          pointBackgroundColor: '#ff4d4d',
          borderWidth: 2,
          fill: false
        }]
      },
      options: {
        responsive: true,
        plugins: {
          legend: { display: false }
        },
        scales: {
          x: {
            title: {
              display: true,
              text: 'Dia'
            },
            ticks: {
              color: t.text
            },
            grid: {
              color: t.grid
            }
          },
          y: {
            title: {
              display: true,
              text: 'BPM (Média)'
            },
            ticks: {
              color: t.text
            },
            grid: {
              color: t.grid
            }
          }
        }
      }
    });
  }

// =========================
// PDF
// =========================
private criarPdfBase64(
  res: ResumoPdfResponse,
  dataInicial: string,
  dataFinal: string
): string {
  const dataUri = this.criarDocumentoRelatorio(
    res,
    dataInicial,
    dataFinal
  ).output('datauristring');
  const separator = dataUri.indexOf(',');
  if (separator < 0) {
    throw new Error('O documento gerado não possui um formato PDF válido.');
  }
  return dataUri.slice(separator + 1);
}

baixarPDF() {
  this.abrirModalPeriodo('download');
}

enviarMedicos() {
  if (!this.enviandoEmail) {
    this.abrirModalPeriodo('email');
  }
}

abrirModalPeriodo(acao: AcaoRelatorio) {
  if (!this.cdPaciente) {
    this.erroCarregamento = 'Não foi possível identificar o paciente. Faça login novamente e tente outra vez.';
    return;
  }
  if (this.enviandoEmail) return;

  this.acaoRelatorio = acao;
  this.dataInicial = '';
  this.dataFinal = '';
  this.erroDatas = '';
  this.dataHoje = this.obterHojeISO();
  this.modalPeriodoAberto = true;
}

fecharModalPeriodo() {
  this.modalPeriodoAberto = false;
  this.erroDatas = '';
}

confirmarPeriodo() {
  if (!this.dataInicial || !this.dataFinal) {
    this.erroDatas = 'Informe a data inicial e a data final.';
    return;
  }

  if (!this.dataISOValida(this.dataInicial) || !this.dataISOValida(this.dataFinal)) {
    this.erroDatas = 'Informe datas válidas.';
    return;
  }
  if (this.dataInicial > this.dataFinal) {
    this.erroDatas = 'A data inicial não pode ser posterior à data final.';
    return;
  }
  if (this.dataInicial > this.dataHoje || this.dataFinal > this.dataHoje) {
    this.erroDatas = 'Não é permitido selecionar datas futuras.';
    return;
  }

  const { dataInicial, dataFinal, acaoRelatorio } = this;
  this.fecharModalPeriodo();
  this.processarRelatorio(acaoRelatorio, dataInicial, dataFinal);
}

private processarRelatorio(
  acao: AcaoRelatorio,
  dataInicial: string,
  dataFinal: string
) {
  const cdPaciente = this.cdPaciente;
  if (!cdPaciente) return;

  if (acao === 'email') {
    this.enviandoEmail = true;
  }

  this.http.get<ResumoPdfResponse>(
    `https://geriatric-care.onrender.com/resumo-pdf/${cdPaciente}` +
    `?data_inicial=${encodeURIComponent(dataInicial)}` +
    `&data_final=${encodeURIComponent(dataFinal)}`
  ).subscribe({
    next: async res => {
      let pdfBase64: string;
      try {
        pdfBase64 = this.criarPdfBase64(res, dataInicial, dataFinal);
      } catch (err: unknown) {
        this.enviandoEmail = false;
        console.error('ERRO PDF:', err);
        alert(`Não foi possível gerar o PDF: ${String(err)}`);
        return;
      }

      if (acao === 'download') {
        try {
          const nomeArquivo = `relatorio-bpm-${Date.now()}.pdf`;
          if (Capacitor.isNativePlatform()) {
            await Filesystem.writeFile({
              path: nomeArquivo,
              data: pdfBase64,
              directory: Directory.Documents
            });
          } else {
            const bytes = Uint8Array.from(atob(pdfBase64), caractere =>
              caractere.charCodeAt(0)
            );
            const url = URL.createObjectURL(
              new Blob([bytes], { type: 'application/pdf' })
            );
            const link = document.createElement('a');
            link.href = url;
            link.download = nomeArquivo;
            document.body.appendChild(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
          }
          alert('PDF salvo com sucesso!');
        } catch (err: unknown) {
          console.error('ERRO PDF:', err);
          alert(`Erro ao salvar PDF: ${String(err)}`);
        }
        return;
      }

      this.http.post(
        `https://geriatric-care.onrender.com/enviar-medicos/${cdPaciente}`,
        { pdf_base64: pdfBase64 }
      ).subscribe({
        next: () => {
          this.enviandoEmail = false;
          alert('E-mail enviado com sucesso');
        },
        error: err => {
          this.enviandoEmail = false;
          const falhas = err.error?.falhas ?? [];
          const detalheFalhas = falhas.length
            ? ` ${falhas.map((falha: any) => `${falha.email ?? falha.medico}: ${falha.erro}`).join('; ')}`
            : '';
          alert(
            `${err.error?.erro ?? err.error?.mensagem ?? 'Falha ao enviar o e-mail.'}${detalheFalhas}`
          );
        }
      });
    },
    error: err => {
      this.enviandoEmail = false;
      const mensagem = err.error?.erro ?? err.message;
      alert(
        acao === 'download'
          ? `Não foi possível gerar o relatório: ${mensagem}`
          : `Não foi possível gerar o relatório para envio: ${mensagem}`
      );
    }
  });
}

private obterHojeISO(): string {
  const hoje = new Date();
  const mes = String(hoje.getMonth() + 1).padStart(2, '0');
  const dia = String(hoje.getDate()).padStart(2, '0');
  return `${hoje.getFullYear()}-${mes}-${dia}`;
}

private formatarData(data: string): string {
  const [ano, mes, dia] = data.split('-');
  return `${dia}/${mes}/${ano}`;
}

private dataISOValida(data: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return false;

  const [ano, mes, dia] = data.split('-').map(Number);
  const valor = new Date(ano, mes - 1, dia);
  return valor.getFullYear() === ano &&
    valor.getMonth() === mes - 1 &&
    valor.getDate() === dia;
}
}