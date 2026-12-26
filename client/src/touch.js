import { MAX_RAGE } from '/shared/constants.js?v=match1';
import { getFighterConfig } from '/shared/fighters.js?v=match1';

export const touchLayout = matchMedia('(any-pointer: coarse), (max-width: 900px)');

const actions = [
  ['punch', 'Đấm'], ['kick', 'Đá'], ['guard', 'Đỡ'],
  ['special1', 'Chiêu 1'], ['special2', 'Chiêu 2'], ['throw', 'Vật'],
];

// Một ngón giữ cần, những ngón còn lại nhận nút độc lập cho đến lúc nhả.
export class TouchControls {
  constructor(root, send) {
    this.root = root;
    this.send = send;
    this.pointers = new Map();
    this.pads = [];
    root.addEventListener('pointerdown', e => this.press(e));
    root.addEventListener('pointermove', e => {
      const contact = this.pointers.get(e.pointerId);
      if (contact?.box) this.move(e, contact);
    });
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      root.addEventListener(event, e => this.release(e.pointerId));
    }
    root.addEventListener('contextmenu', e => e.preventDefault());
  }

  setup({ mode, mySlot, p1Pick, p2Pick }) {
    this.reset();
    this.root.replaceChildren();
    this.pads = [];
    this.local = mode !== 'online';
    this.root.parentElement.classList.toggle('touch-ui', touchLayout.matches);
    this.root.classList.toggle('dual', mode === 'local');
    if (!touchLayout.matches || mode === 'spectator') return;

    // Khi đấu mạng, bộ nút đầu tiên luôn điều khiển vị trí server cấp, kể cả P2.
    const slots = mode === 'local' ? ['p1', 'p2'] : [mode === 'online' ? mySlot : 'p1'];
    for (const slot of slots) {
      const fighter = getFighterConfig(slot === 'p2' ? p2Pick : p1Pick);
      const costs = { special1: fighter.moves.special1.rageCost, special2: fighter.moves.special2.rageCost };
      const el = document.createElement('div');
      el.className = 'touch-pad';
      el.dataset.slot = slot;
      el.innerHTML = `
        <div class="pad-info">
          <span class="pad-slot">${slot.toUpperCase()}</span>
          <strong>${fighter.name}</strong>
          <span class="pad-rage"></span>
          <div class="pad-meter"><i></i></div>
        </div>
        <div class="stick" role="group" aria-label="Di chuyển, nhảy, ngồi">
          <i data-dir="up"></i><i data-dir="right"></i><i data-dir="down"></i><i data-dir="left"></i>
          <div class="knob"></div>
        </div>
        <div class="pad-actions">
          ${actions.map(([action, label]) => `
            <button type="button" class="pad-button" data-action="${action}">
              ${label}${costs[action] ? `<small>${costs[action]} Nộ</small>` : ''}
            </button>`).join('')}
        </div>
        <div class="pad-tips"><span><b>↑</b> Nhảy</span><span><b>↓</b> Ngồi</span><span><b>↔ + Đỡ</b> Lướt</span><span><b>Vật</b> Phá đỡ</span></div>`;
      this.root.append(el);
      this.pads.push({
        el, slot, costs, held: {}, taps: null,
        meter: el.querySelector('.pad-meter i'), rageText: el.querySelector('.pad-rage'),
        skills: [...el.querySelectorAll('button')].filter(b => costs[b.dataset.action]),
        knob: el.querySelector('.knob'), arrows: [...el.querySelectorAll('[data-dir]')],
      });
    }
  }

  press(e) {
    const target = e.target.closest('.stick, button');
    if (!target || this.root.inert || e.button !== 0) return;
    e.preventDefault();
    for (const contact of this.pointers.values()) {
      if (contact.target === target) return;
    }
    const pad = this.pads.find(p => p.el.contains(target));
    const action = target.dataset.action;
    const contact = { target, pad, action };
    target.setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, contact);
    target.classList.add('held');
    if (!action) {
      contact.box = target.getBoundingClientRect();
      this.move(e, contact);
      return;
    }
    pad.held[action] = true;
    // Chạm và nhả giữa hai khung hình vẫn phải kích hoạt đúng một lần khi đấu offline.
    if (this.local) (pad.taps ??= {})[action] = true;
    else this.send();
  }

  move(e, { box, pad }) {
    const radius = box.width / 2;
    const x = (e.clientX - box.left) / radius - 1;
    const y = (e.clientY - box.top) / radius - 1;
    const length = Math.hypot(x, y);
    const scale = radius * 0.48 / Math.max(0.48, length);
    pad.knob.style.transform = `translate(${x * scale}px, ${y * scale}px)`;

    // Vùng nghỉ ở tâm và 8 hướng cho nhảy chéo, giữ thấp và quét chân.
    const threshold = Math.max(.18, length * Math.sin(Math.PI / 8));
    const dirs = { left: -x > threshold, right: x > threshold, up: -y > threshold, down: y > threshold };
    let changed = false;
    for (const arrow of pad.arrows) {
      const key = arrow.dataset.dir;
      if (dirs[key] === Boolean(pad.held[key])) continue;
      changed = true;
      arrow.classList.toggle('lit', dirs[key]);
      if (dirs[key]) {
        pad.held[key] = true;
        if (this.local) (pad.taps ??= {})[key] = true;
      } else delete pad.held[key];
    }
    if (changed && !this.local) this.send();
  }

  release(id, notify = true) {
    const contact = this.pointers.get(id);
    if (!contact) return;
    this.pointers.delete(id);
    const { target, pad, action } = contact;
    target.classList.remove('held');
    if (action) delete pad.held[action];
    else {
      pad.knob.style.transform = '';
      for (const arrow of pad.arrows) {
        arrow.classList.remove('lit');
        delete pad.held[arrow.dataset.dir];
      }
    }
    if (notify && !this.local) this.send();
  }

  reset() {
    // Nhả mọi ngón cùng lúc để server không nhận một chuỗi lệnh trung gian khi xoay máy.
    const wasHeld = this.pointers.size > 0;
    for (const id of this.pointers.keys()) this.release(id, false);
    for (const pad of this.pads) pad.taps = null;
    if (wasHeld && !this.local) this.send();
  }

  // Chỉ ghép phím đang chạm để vẫn dùng được bàn phím ngoài cùng lúc.
  merge(input, index) {
    const pad = this.pads[index];
    if (!pad) return input;
    Object.assign(input, pad.held, pad.taps);
    if (pad.taps) pad.taps = null;
    return input;
  }

  update(state) {
    for (const pad of this.pads) {
      const rage = state.fighters[pad.slot].rage;
      if (pad.rage === rage) continue;
      pad.rage = rage;
      pad.rageText.textContent = `${rage} Nộ`;
      pad.meter.style.transform = `scaleX(${rage / MAX_RAGE})`;
      for (const btn of pad.skills) {
        btn.classList.toggle('charged', rage >= pad.costs[btn.dataset.action]);
      }
    }
  }
}
