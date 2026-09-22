'use client';

import React, { useEffect, useRef } from 'react';
import styles from './CubeLinesCanvas.module.css';

interface Point2D {
  x: number;
  y: number;
}

export default function CubeLinesCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    let animationFrameId: number;
    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = window.devicePixelRatio || 1;

    const updateCanvasSize = () => {
      if (!canvas) return;
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };

    updateCanvasSize();
    window.addEventListener('resize', updateCanvasSize);

    // Mouse & touch tracking for dynamic 3D perspective tilt
    const pointer = {
      x: 0,
      y: 0,
      targetX: 0,
      targetY: 0,
    };

    const handleMouseMove = (e: MouseEvent) => {
      pointer.targetX = e.clientX / width - 0.5;
      pointer.targetY = e.clientY / height - 0.5;
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches.length > 0) {
        const touch = e.touches[0];
        pointer.targetX = touch.clientX / width - 0.5;
        pointer.targetY = touch.clientY / height - 0.5;
      }
    };

    const handlePointerLeave = () => {
      pointer.targetX = 0;
      pointer.targetY = 0;
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('touchmove', handleTouchMove, { passive: true });
    document.addEventListener('mouseleave', handlePointerLeave);
    window.addEventListener('touchend', handlePointerLeave);

    const startTime = performance.now();
    const introDuration = 1400; // ms

    // Helper: find intersection of ray from (x0, y0) through (x1, y1) with screen borders
    const extendRayToBorders = (
      x0: number,
      y0: number,
      x1: number,
      y1: number,
      w: number,
      h: number,
      margin = 40
    ): Point2D | null => {
      const dx = x1 - x0;
      const dy = y1 - y0;
      if (Math.abs(dx) < 1e-5 && Math.abs(dy) < 1e-5) return null;

      const minX = -margin;
      const maxX = w + margin;
      const minY = -margin;
      const maxY = h + margin;

      let maxT = -Infinity;

      if (dx > 1e-5) {
        const t = (maxX - x0) / dx;
        if (t > 0) maxT = Math.max(maxT, t);
      } else if (dx < -1e-5) {
        const t = (minX - x0) / dx;
        if (t > 0) maxT = Math.max(maxT, t);
      }

      if (dy > 1e-5) {
        const t = (maxY - y0) / dy;
        if (t > 0) maxT = Math.max(maxT, t);
      } else if (dy < -1e-5) {
        const t = (minY - y0) / dy;
        if (t > 0) maxT = Math.max(maxT, t);
      }

      if (maxT <= 0 || !isFinite(maxT)) return null;

      return {
        x: x0 + dx * maxT,
        y: y0 + dy * maxT,
      };
    };

    const render = (now: number) => {
      const elapsed = now - startTime;
      const introProgress = Math.min(elapsed / introDuration, 1);
      const easeIntro = 1 - Math.pow(1 - introProgress, 3);

      // Smooth camera interpolation
      pointer.x += (pointer.targetX - pointer.x) * 0.05;
      pointer.y += (pointer.targetY - pointer.y) * 0.05;

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      // Vanishing point shifted dynamically by mouse
      const baseHorizonY = height * 0.54;
      const vanishX = width / 2 + pointer.x * (width * 0.28);
      const vanishY = baseHorizonY + pointer.y * (height * 0.20);

      // 1. HORIZON BASE LINE
      ctx.save();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = `rgba(255, 255, 255, ${0.28 * easeIntro})`;
      ctx.beginPath();
      ctx.moveTo(0, vanishY);
      ctx.lineTo(width, vanishY);
      ctx.stroke();
      ctx.restore();

      // 2. FLOOR PERSPECTIVE GRID LINES (Radiating downward from vanishing point)
      // Longitudinal straight rays streaming into the distance
      const numFloorRays = 32;
      ctx.save();
      ctx.lineWidth = 1.2;

      for (let i = 0; i <= numFloorRays; i++) {
        // Spread evenly across the bottom width
        const bottomTargetX = (i / numFloorRays) * (width * 1.8) - width * 0.4 + pointer.x * (width * 0.15);
        const bottomTargetY = height + 40;

        const borderEnd = extendRayToBorders(vanishX, vanishY, bottomTargetX, bottomTargetY, width, height);
        if (borderEnd) {
          const distFromCenter = Math.abs(i - numFloorRays / 2) / (numFloorRays / 2);
          const alpha = (0.24 - distFromCenter * 0.10) * easeIntro;

          ctx.strokeStyle = `rgba(255, 255, 255, ${Math.max(0.08, alpha)})`;
          ctx.beginPath();
          ctx.moveTo(vanishX, vanishY);
          // Animated sweep from vanishing point to border
          const drawX = vanishX + (borderEnd.x - vanishX) * easeIntro;
          const drawY = vanishY + (borderEnd.y - vanishY) * easeIntro;
          ctx.lineTo(drawX, drawY);
          ctx.stroke();
        }
      }
      ctx.restore();

      // 3. TRANSVERSE PERSPECTIVE HORIZONTAL LINES (Floor grid lines with 1/z depth)
      const numTransverse = 16;
      ctx.save();
      ctx.lineWidth = 1;

      for (let i = 1; i <= numTransverse; i++) {
        // True perspective depth distribution: spacing expands towards the camera
        const t = Math.pow(i / numTransverse, 2.2);
        const lineY = vanishY + t * (height - vanishY);

        if (lineY > vanishY + 4 && lineY <= height + 20) {
          const alpha = (0.08 + t * 0.22) * easeIntro;
          ctx.strokeStyle = `rgba(255, 255, 255, ${alpha})`;
          ctx.beginPath();
          ctx.moveTo(0, lineY);
          ctx.lineTo(width, lineY);
          ctx.stroke();
        }
      }
      ctx.restore();

      // 4. OVERHEAD / SKY PERSPECTIVE RAYS (Radiating upward creating spatial depth)
      const numSkyRays = 18;
      ctx.save();
      ctx.lineWidth = 1;

      for (let i = 0; i <= numSkyRays; i++) {
        const topTargetX = (i / numSkyRays) * (width * 1.6) - width * 0.3 - pointer.x * (width * 0.12);
        const topTargetY = -40;

        const borderEnd = extendRayToBorders(vanishX, vanishY, topTargetX, topTargetY, width, height);
        if (borderEnd) {
          const distFromCenter = Math.abs(i - numSkyRays / 2) / (numSkyRays / 2);
          const alpha = (0.16 - distFromCenter * 0.08) * easeIntro;

          ctx.strokeStyle = `rgba(255, 255, 255, ${Math.max(0.05, alpha)})`;
          ctx.beginPath();
          ctx.moveTo(vanishX, vanishY);
          const drawX = vanishX + (borderEnd.x - vanishX) * easeIntro;
          const drawY = vanishY + (borderEnd.y - vanishY) * easeIntro;
          ctx.lineTo(drawX, drawY);
          ctx.stroke();
        }
      }
      ctx.restore();

      // 5. ARCHITECTURAL VERTICAL GUIDE LINES (Passing through key perspective nodes)
      ctx.save();
      ctx.lineWidth = 1.2;
      const verticalAnchors = [0.12, 0.28, 0.50, 0.72, 0.88];

      verticalAnchors.forEach((frac, idx) => {
        const vx = width * frac + pointer.x * (width * 0.08);
        const alpha = (idx === 2 ? 0.32 : 0.18) * easeIntro;
        ctx.strokeStyle = `rgba(255, 255, 255, ${alpha})`;

        ctx.beginPath();
        ctx.moveTo(vx, 0);
        ctx.lineTo(vx, height);
        ctx.stroke();
      });
      ctx.restore();

      // 6. DIAGONAL PERSPECTIVE CROSSING LINES (Corner to corner spatial structure)
      ctx.save();
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = `rgba(255, 255, 255, ${0.16 * easeIntro})`;

      // Left-to-right diagonal
      ctx.beginPath();
      ctx.moveTo(-20, vanishY - height * 0.4);
      ctx.lineTo(width + 20, height + 40);
      ctx.stroke();

      // Right-to-left diagonal
      ctx.beginPath();
      ctx.moveTo(width + 20, vanishY - height * 0.4);
      ctx.lineTo(-20, height + 40);
      ctx.stroke();
      ctx.restore();

      // 7. VANISHING CENTER NODE (Clean, sharp intersection point at horizon center)
      ctx.save();
      ctx.fillStyle = `rgba(255, 255, 255, ${0.85 * easeIntro})`;
      ctx.beginPath();
      ctx.arc(vanishX, vanishY, 2.0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.restore(); // restore dpr scale

      animationFrameId = requestAnimationFrame(render);
    };

    animationFrameId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animationFrameId);
      window.removeEventListener('resize', updateCanvasSize);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('touchmove', handleTouchMove);
      document.removeEventListener('mouseleave', handlePointerLeave);
      window.removeEventListener('touchend', handlePointerLeave);
    };
  }, []);

  return (
    <div className={styles.canvasContainer}>
      <canvas ref={canvasRef} className={styles.canvas} />
    </div>
  );
}
