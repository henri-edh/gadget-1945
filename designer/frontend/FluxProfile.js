const ChartLib = globalThis.Chart;

if (!ChartLib) {
  throw new Error('Chart.js was not loaded before FluxProfile initialization.');
}

const annotationPlugin = {
  id: 'criticalAnnotations',
  afterDraw(chart, _args, options) {
    if (!options) return;
    const { ctx, chartArea, scales } = chart;
    if (!chartArea) return;

    const drawMarker = (value, color, label, dashed = false, width = 2) => {
      if (value == null || !Number.isFinite(value)) return;
      const x = scales.x.getPixelForValue(value);
      if (x < chartArea.left || x > chartArea.right) return;

      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      if (dashed) ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(x, chartArea.top);
      ctx.lineTo(x, chartArea.bottom);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = color;
      ctx.font = '12px "Courier Prime", monospace';
      ctx.fillText(label, Math.min(x + 8, chartArea.right - 136), chartArea.top + (dashed ? 18 : 34));
      ctx.restore();
    };

    drawMarker(options.interfaceRadius, '#ffbf65', 'core / tamper', true, 1.75);
    drawMarker(options.criticalRadius, '#ff6f59', 'critical radius', false, 2.4);
  },
};

ChartLib.register(annotationPlugin);

export default class FluxProfile {
  constructor(canvas) {
    this.chart = new ChartLib(canvas, {
      type: 'line',
      data: {
        datasets: [
          {
            label: 'Normalized flux',
            data: [],
            parsing: false,
            borderColor: '#ffd07a',
            borderWidth: 3,
            pointRadius: 0,
            cubicInterpolationMode: 'monotone',
            tension: 0.18,
            fill: true,
            backgroundColor: (context) => {
              const chart = context.chart;
              const { ctx, chartArea } = chart;
              if (!chartArea) return 'rgba(255, 208, 122, 0.22)';
              const gradient = ctx.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
              gradient.addColorStop(0, 'rgba(255, 216, 132, 0.40)');
              gradient.addColorStop(0.55, 'rgba(255, 141, 85, 0.20)');
              gradient.addColorStop(1, 'rgba(255, 141, 85, 0.03)');
              return gradient;
            },
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        layout: {
          padding: { top: 14, right: 10, bottom: 0, left: 0 },
        },
        interaction: {
          mode: 'index',
          intersect: false,
        },
        scales: {
          x: {
            type: 'linear',
            min: 0,
            ticks: {
              color: '#ecd5ab',
              maxTicksLimit: 7,
              callback: (value) => `${Number(value).toFixed(1)} cm`,
            },
            grid: {
              color: 'rgba(255, 204, 120, 0.16)',
            },
            border: {
              color: 'rgba(255, 199, 116, 0.32)',
            },
            title: {
              display: true,
              text: 'radius',
              color: '#ffd286',
            },
          },
          y: {
            min: 0,
            max: 1.05,
            ticks: {
              color: '#ecd5ab',
            },
            grid: {
              color: 'rgba(255, 204, 120, 0.13)',
            },
            border: {
              color: 'rgba(255, 199, 116, 0.32)',
            },
            title: {
              display: true,
              text: 'φ(r) / φ(0)',
              color: '#ffd286',
            },
          },
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: 'rgba(18, 12, 8, 0.97)',
            borderColor: 'rgba(255, 199, 116, 0.42)',
            borderWidth: 1,
            titleColor: '#fff0d1',
            bodyColor: '#f5ddb0',
            callbacks: {
              title: (items) => `r = ${items[0].raw.x.toFixed(2)} cm`,
              label: (item) => `φ = ${item.raw.y.toFixed(3)}`,
            },
          },
          criticalAnnotations: {
            interfaceRadius: null,
            criticalRadius: null,
          },
        },
      },
    });
  }

  update(simulation) {
    const data = simulation.r.map((value, index) => ({ x: value, y: simulation.phi[index] }));
    this.chart.data.datasets[0].data = data;
    this.chart.options.scales.x.max = Math.max(
      simulation.extrapolated_boundary_cm,
      simulation.critical_radius_cm + 0.75,
    );
    this.chart.options.plugins.criticalAnnotations = {
      interfaceRadius:
        simulation.reflector_label && simulation.physical_outer_radius_cm > simulation.core_radius_cm
          ? simulation.interface_radius_cm
          : null,
      criticalRadius: simulation.critical_radius_cm,
    };
    this.chart.update('none');
  }
}
