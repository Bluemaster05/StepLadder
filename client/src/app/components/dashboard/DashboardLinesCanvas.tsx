'use client';

import React, { useEffect, useRef } from 'react';
import styles from './DashboardLinesCanvas.module.css';

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function getProgress(elapsed: number, startDelay: number, duration: number): number {
  if (elapsed < startDelay) return 0;
  if (elapsed >= startDelay + duration) return 1;
  const p = (elapsed - startDelay) / duration;
  return easeOutCubic(p);
}

export default function DashboardLinesCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    let animationFrameId: number;
    let width = canvas.parentElement?.clientWidth || window.innerWidth;
    let height = canvas.parentElement?.clientHeight || window.innerHeight;
    let dpr = window.devicePixelRatio || 1;

    const updateCanvasSize = () => {
      if (!canvas) return;
      width = canvas.parentElement?.clientWidth || window.innerWidth;
      height = canvas.parentElement?.clientHeight || window.innerHeight;
      dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };

    updateCanvasSize();
    window.addEventListener('resize', updateCanvasSize);

    // Mouse tracking for subtle dashboard parallax
    const pointer = {
      x: 0,
      y: 0,
      targetX: 0,
      targetY: 0,
    };

    const handleMouseMove = (e: MouseEvent) => {
      pointer.targetX = e.clientX / window.innerWidth - 0.5;
      pointer.targetY = e.clientY / window.innerHeight - 0.5;
    };

    const handlePointerLeave = () => {
      pointer.targetX = 0;
      pointer.targetY = 0;
    };

    window.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseleave', handlePointerLeave);

    const startTime = performance.now();

    const render = (now: number) => {
      const elapsed = now - startTime;

      pointer.x += (pointer.targetX - pointer.x) * 0.04;
      pointer.y += (pointer.targetY - pointer.y) * 0.04;

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      const shiftX = pointer.x * 16;
      const shiftY = pointer.y * 12;

      // Determine theme from document or default to dark
      const isDark = document.documentElement.getAttribute('data-theme') !== 'light';
      const lineBaseColor = isDark ? '255, 255, 255' : '30, 41, 59';

      // ========================================================
      // 1. HORIZON & PERSPECTIVE RAY PROJECTION ("coming out of screen")
      // ========================================================
      const horizonY = height * 0.72 + shiftY * 0.5;
      const vanishX = width * 0.5 + shiftX * 2;

      // Horizon line: spreads outwards from center vanishing point
      const horizonProg = getProgress(elapsed, 40, 700);
      if (horizonProg > 0) {
        const leftH = vanishX - vanishX * horizonProg;
        const rightH = vanishX + (width - vanishX) * horizonProg;
        ctx.save();
        ctx.lineWidth = 1;
        ctx.strokeStyle = `rgba(${lineBaseColor}, ${0.06 * horizonProg})`;
        ctx.beginPath();
        ctx.moveTo(leftH, horizonY);
        ctx.lineTo(rightH, horizonY);
        ctx.stroke();
        ctx.restore();
      }

      // Perspective floor rays shooting out towards the viewer/screen bottom
      const rays = 8;
      for (let i = 0; i <= rays; i++) {
        const rayDelay = 120 + i * 35;
        const rayProg = getProgress(elapsed, rayDelay, 850);

        if (rayProg > 0) {
          const bottomX = (i / rays) * (width * 1.4) - width * 0.2 + shiftX;
          const currentX = vanishX + (bottomX - vanishX) * rayProg;
          const currentY = horizonY + (height - horizonY) * rayProg;

          ctx.save();
          ctx.lineWidth = 1;
          ctx.strokeStyle = `rgba(${lineBaseColor}, ${0.06 * rayProg})`;
          ctx.beginPath();
          ctx.moveTo(vanishX, horizonY);
          ctx.lineTo(currentX, currentY);
          ctx.stroke();

          // Subtle lead head glow while ray is projecting out
          if (rayProg > 0.05 && rayProg < 0.98) {
            ctx.fillStyle = `rgba(${lineBaseColor}, ${0.2 * (1 - rayProg)})`;
            ctx.fillRect(currentX - 1, currentY - 1, 2, 2);
          }
          ctx.restore();
        }
      }

      // Transverse depth rungs spreading outward sequentially as rays arrive
      for (let i = 1; i <= 5; i++) {
        const rungDelay = 300 + i * 110;
        const rungProg = getProgress(elapsed, rungDelay, 600);

        if (rungProg > 0) {
          const t = Math.pow(i / 5, 2.0);
          const y = horizonY + t * (height - horizonY);
          const leftR = vanishX - vanishX * rungProg;
          const rightR = vanishX + (width - vanishX) * rungProg;

          ctx.save();
          ctx.lineWidth = 1;
          ctx.strokeStyle = `rgba(${lineBaseColor}, ${0.05 * rungProg})`;
          ctx.beginPath();
          ctx.moveTo(leftR, y);
          ctx.lineTo(rightR, y);
          ctx.stroke();
          ctx.restore();
        }
      }

      // ========================================================
      // 2. SIGNATURE RIGHT-EDGE VERTICAL ALIGNMENT LINE
      // Draws from top to bottom
      // ========================================================
      const verticalX = width - Math.max(32, width * 0.05) + shiftX * 0.5;
      const vertProg = getProgress(elapsed, 450, 900);

      if (vertProg > 0) {
        const currentVertY = height * vertProg;
        ctx.save();
        ctx.lineWidth = 1;
        ctx.strokeStyle = `rgba(${lineBaseColor}, ${0.12 * vertProg})`;
        ctx.beginPath();
        ctx.moveTo(verticalX, 0);
        ctx.lineTo(verticalX, currentVertY);
        ctx.stroke();

        // Lead drawing point while line is being drawn
        if (vertProg > 0.02 && vertProg < 0.99) {
          ctx.fillStyle = `rgba(${lineBaseColor}, 0.45)`;
          ctx.fillRect(verticalX - 1, currentVertY - 1.5, 2, 3);
        }
        ctx.restore();
      }

      // ========================================================
      // 3. SIGNATURE RIGHT-EDGE DIAGONAL ACCENT LINE
      // Sweeps from bottom-right up towards top border
      // ========================================================
      const diagProg = getProgress(elapsed, 650, 950);

      if (diagProg > 0) {
        const diagStartX = width * 0.65 + shiftX;
        const diagStartY = height;
        const intersectY = Math.min(height * 0.22, 160) + shiftY;
        const diagDx = verticalX - diagStartX;
        const diagDy = intersectY - diagStartY;
        const extendFactor = 1.3;

        const targetX = diagStartX + diagDx * extendFactor;
        const targetY = diagStartY + diagDy * extendFactor;

        const currentDiagX = diagStartX + (targetX - diagStartX) * diagProg;
        const currentDiagY = diagStartY + (targetY - diagStartY) * diagProg;

        ctx.save();
        ctx.lineWidth = 1;
        ctx.strokeStyle = `rgba(${lineBaseColor}, ${0.11 * diagProg})`;
        ctx.beginPath();
        ctx.moveTo(diagStartX, diagStartY);
        ctx.lineTo(currentDiagX, currentDiagY);
        ctx.stroke();

        // Lead drawing point while sweeping upwards
        if (diagProg > 0.02 && diagProg < 0.99) {
          ctx.fillStyle = `rgba(${lineBaseColor}, 0.4)`;
          ctx.fillRect(currentDiagX - 1.5, currentDiagY - 1.5, 3, 3);
        }
        ctx.restore();
      }

      ctx.restore(); // restore dpr scale

      animationFrameId = requestAnimationFrame(render);
    };

    animationFrameId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animationFrameId);
      window.removeEventListener('resize', updateCanvasSize);
      window.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseleave', handlePointerLeave);
    };
  }, []);

  return (
    <div className={styles.container}>
      <canvas ref={canvasRef} className={styles.canvas} />
    </div>
  );
}
