const CATEGORY_COLORS = {
  living: '#00f3ff',
  programming: '#39ff14',
  extinct: '#ffb703',
  reconstructed: '#ff9e00',
  conlang: '#d946ef'
};

const CATEGORY_LABELS = {
  living: 'Living',
  programming: 'Code',
  extinct: 'Extinct',
  reconstructed: 'Reconstructed',
  conlang: 'Constructed'
};

const loadedFonts = new Set();
let playlist = [];
let currentIndex = 0;
let speedMultiplier = 1;
let progress = 0;
let lastTimestamp = 0;
const BASE_DURATION_MS = 9500;

const phraseEl = document.getElementById('phraseText');
const wrapperEl = document.getElementById('crawlWrapper');
const hudEl = document.getElementById('langHud');
const warpBtn = document.getElementById('warpBtn');
const nextBtn = document.getElementById('nextBtn');
const audioBtn = document.getElementById('audioBtn');

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function buildBalancedPlaylist(rawData) {
  const living = rawData
    .filter(x => x.category === 'living')
    .sort((a, b) => (b.speakers || 0) - (a.speakers || 0));

  const allCode = rawData
    .filter(x => x.category === 'programming')
    .sort((a, b) => (b.speakers || 0) - (a.speakers || 0));

  const topCode = allCode.slice(0, 15);
  const rareCodeSample = shuffle(allCode.slice(15)).slice(0, 75);

  const special = rawData.filter(x =>
    ['extinct', 'reconstructed', 'conlang'].includes(x.category)
  );

  const cosmicMix = shuffle([...special, ...rareCodeSample]);
  return [...living, ...topCode, ...cosmicMix];
}

function preloadFont(fontName) {
  if (!fontName || loadedFonts.has(fontName)) return;
  loadedFonts.add(fontName);
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = `https://googleapis.com{encodeURIComponent(fontName)}&display=swap`;
  document.head.appendChild(link);
}

let audioCtx = null;
let isAudioOn = false;

function startAudio() {
  if (!audioCtx) {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    audioCtx = new AudioContext();
    const osc1 = audioCtx.createOscillator();
    const osc2 = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc1.type = 'sine';
    osc2.type = 'triangle';
    osc1.frequency.value = 110;
    osc2.frequency.value = 164.81;
    gain.gain.value = 0.09;
    osc1.connect(gain);
    osc2.connect(gain);
    gain.connect(audioCtx.destination);
    osc1.start();
    osc2.start();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume();
  }
  if (audioCtx.state === 'running') {
    isAudioOn = true;
    audioBtn.textContent = 'SOUND: ON';
    audioBtn.classList.add('active');
  }
}

function toggleAudio() {
  if (!isAudioOn) {
    startAudio();
    playStaticBurst();
  } else {
    audioCtx.suspend();
    isAudioOn = false;
    audioBtn.textContent = 'SOUND: OFF';
    audioBtn.classList.remove('active');
  }
}

function playStaticBurst() {
  if (!isAudioOn || !audioCtx) return;

  const now = audioCtx.currentTime;
  const duration = 0.85; // Длительность шипения (совпадает с глитчем в углу)
  const bufferSize = Math.floor(audioCtx.sampleRate * duration);
  const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
  const data = buffer.getChannelData(0);

  // Генерируем чистый белый шум без резкого стартового пика
  for (let i = 0; i < bufferSize; i++) {
    data[i] = Math.random() * 2 - 1;
  }

  const noise = audioCtx.createBufferSource();
  noise.buffer = buffer;

  // Широкополосный фильтр со сдвигом частоты (эффект радио/ТВ-перенастройки)
  const filter = audioCtx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.value = 0.5;
  filter.frequency.setValueAtTime(1600, now);
  filter.frequency.exponentialRampToValueAtTime(2800, now + 0.35);
  filter.frequency.exponentialRampToValueAtTime(1350, now + 0.65);
  filter.frequency.exponentialRampToValueAtTime(2100, now + duration);


  // Плавная огибающая: убираем удар на старте и делаем мягкое эфирное затухание
  const gain = audioCtx.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(0.09, now + 0.22); // медленный мягкий вдох
  gain.gain.linearRampToValueAtTime(0.045, now + 0.45); // лёгкий провал волны
  gain.gain.linearRampToValueAtTime(0.08, now + 0.62); // вторая мягкая волна
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration); // долгое затухание


  noise.connect(filter);
  filter.connect(gain);
  gain.connect(audioCtx.destination);

  noise.start(now);
  noise.stop(now + duration);
}

function showSlide(index) {
  if (!playlist.length) return;
  const item = playlist[index];
  const nextItem = playlist[(index + 1) % playlist.length];
  const nextNextItem = playlist[(index + 2) % playlist.length];

  preloadFont(item.font);
  preloadFont(nextItem.font);
  preloadFont(nextNextItem.font);

  const color = CATEGORY_COLORS[item.category] || '#00f3ff';
  document.documentElement.style.setProperty('--neon-color', color);

  phraseEl.textContent = item.phrase;
  phraseEl.dir = item.dir || 'ltr';
  phraseEl.classList.toggle('is-code', item.category === 'programming');
  phraseEl.style.fontFamily = item.font
    ? `'${item.font}', 'Orbitron', sans-serif`
    : (item.category === 'programming' ? "'JetBrains Mono', monospace" : "'Orbitron', sans-serif");

  hudEl.classList.remove('visible', 'glitching');
  void hudEl.offsetWidth;
  const catTag = CATEGORY_LABELS[item.category] || item.category;
  hudEl.textContent = `(${item.name} · ${catTag})`;
  hudEl.classList.add('visible', 'glitching');
  playStaticBurst();
}

function advanceSlide() {
  progress = 0;
  currentIndex = (currentIndex + 1) % playlist.length;
  showSlide(currentIndex);
}

function animateCrawl(timestamp) {
  if (!lastTimestamp) lastTimestamp = timestamp;
  const dt = timestamp - lastTimestamp;
  lastTimestamp = timestamp;

  if (playlist.length > 0) {
    progress += (dt * speedMultiplier) / BASE_DURATION_MS;
    if (progress >= 1) {
      advanceSlide();
    } else {
      const yTranslate = 42 - progress * 115;
      const zTranslate = 140 - progress * 680;
      const scale = Math.max(0.18, 1.15 - progress * 0.92);

      let opacity = 1;
      if (progress < 0.15) opacity = progress / 0.15;
      else if (progress > 0.72) opacity = Math.max(0, 1 - (progress - 0.72) / 0.28);

      wrapperEl.style.opacity = opacity.toFixed(3);
      wrapperEl.style.transform = `rotateX(28deg) translate3d(0, ${yTranslate}vh, ${zTranslate}px) scale(${scale})`;

      if (progress > 0.85) {
        hudEl.classList.remove('visible');
      }
    }
  }
  requestAnimationFrame(animateCrawl);
}

function initStarfield() {
  const canvas = document.getElementById('starfield');
  const ctx = canvas.getContext('2d');
  let w, h;
  const stars = [];

  function resize() {
    w = canvas.width = window.innerWidth;
    h = canvas.height = window.innerHeight;
  }
  window.addEventListener('resize', resize);
  resize();

  for (let i = 0; i < 240; i++) {
    stars.push({
      x: (Math.random() - 0.5) * w,
      y: (Math.random() - 0.5) * h,
      z: Math.random() * w
    });
  }

  function renderStars() {
    ctx.fillStyle = '#030408';
    ctx.fillRect(0, 0, w, h);
    const cx = w / 2, cy = h / 2;

    for (const s of stars) {
      s.z -= 0.45 * speedMultiplier;
      if (s.z <= 1) {
        s.z = w;
        s.x = (Math.random() - 0.5) * w;
        s.y = (Math.random() - 0.5) * h;
      }
      const sx = cx + (s.x / s.z) * w;
      const sy = cy + (s.y / s.z) * h;
      const size = Math.max(0.4, (1 - s.z / w) * 2.2);
      const alpha = Math.min(1, (1 - s.z / w) * 1.3);

      ctx.fillStyle = `rgba(210, 240, 255, ${alpha})`;
      ctx.fillRect(sx, sy, size, size);
    }
    requestAnimationFrame(renderStars);
  }
  renderStars();
}

warpBtn.addEventListener('click', () => {
  speedMultiplier = speedMultiplier === 1 ? 4 : 1;
  warpBtn.textContent = `WARP ×${speedMultiplier}`;
  warpBtn.classList.toggle('active', speedMultiplier > 1);
});

nextBtn.addEventListener('click', advanceSlide);
audioBtn.addEventListener('click', toggleAudio);

window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') { e.preventDefault(); warpBtn.click(); }
  if (e.code === 'ArrowRight') advanceSlide();
});

initStarfield();
fetch('./languages.json')
  .then(res => res.json())
  .then(data => {
    playlist = buildBalancedPlaylist(data);
    showSlide(0);
    requestAnimationFrame(animateCrawl);
  })
  .catch(err => {
    phraseEl.textContent = 'ERROR LOADING LANGUAGES.JSON';
    console.error(err);
  });

// Попытка автозапуска при открытии + подхват при первом клике/нажатии клавиши
window.addEventListener('load', () => {
  startAudio();
  const unlock = () => {
    if (!isAudioOn) startAudio();
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', unlock);
});