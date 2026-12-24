'use client';

import React, { useEffect, useRef } from 'react';
import styles from './AuthEdgeLines.module.css';

export default function AuthEdgeLines() {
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

    // Mouse tracking for subtle parallax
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
        pointer.targetX = e.touches[0].clientX / width - 0.5;
        pointer.targetY = e.touches[0].clientY / height - 0.5;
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
    const introDuration = 1200; // ms

    const render = (now: number) => {
      const elapsed = now - startTime;
      const introProgress = Math.min(elapsed / introDuration, 1);
      // easeOutCubic
      const ease = 1 - Math.pow(1 - introProgress, 3);

      pointer.x += (pointer.targetX - pointer.x) * 0.05;
      pointer.y += (pointer.targetY - pointer.y) * 0.05;

      // Re-read every frame so the lines follow the theme toggle live
      const isDark = document.documentElement.getAttribute('data-theme') !== 'light';
      const lineRgb = isDark ? '255, 255, 255' : '20, 25, 30';
      const lineAlpha = isDark ? 0.78 : 0.45;

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      // Subtle parallax shifts
      const shiftX = pointer.x * 12;
      const shiftY = pointer.y * 10;

      // 1. VERTICAL LINE NEAR RIGHT EDGE
      // Just outside the header's content on desktop, width - 40px on mobile
      const verticalX = width < 640 
        ? width - 36 + shiftX * 0.5 
        : width * 0.96 + shiftX;

      ctx.save();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = `rgba(${lineRgb}, ${lineAlpha * ease})`;

      // Draw vertical line from top to bottom
      const vDrawHeight = height * ease;
      ctx.beginPath();
      ctx.moveTo(verticalX, 0);
      ctx.lineTo(verticalX, vDrawHeight);
      ctx.stroke();
      ctx.restore();

      // 2. DIAGONAL LINE CROSSING FROM BOTTOM-MIDDLE TO TOP-RIGHT
      // Starts around width * 0.55 on desktop, width * 0.35 on mobile
      const startX = (width < 640 ? width * 0.38 : width * 0.55) + shiftX * 0.8;
      const startY = height;

      // Crosses verticalX near the top
      const intersectY = Math.max(80, Math.min(height * 0.16, 150)) + shiftY;

      // Calculate vector from start to intersection
      const dx = verticalX - startX;
      const dy = intersectY - startY;

      // Extend past intersection to exit the screen
      const extendT = 1.35;
      const endX = startX + dx * extendT;
      const endY = startY + dy * extendT;

      ctx.save();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = `rgba(${lineRgb}, ${lineAlpha * ease})`;

      // Animate line tracing from bottom to top-right
      const curEndX = startX + (endX - startX) * ease;
      const curEndY = startY + (endY - startY) * ease;

      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.lineTo(curEndX, curEndY);
      ctx.stroke();

      // Subtle intersection glow / nodule
      if (ease > 0.85) {
        ctx.fillStyle = `rgba(${lineRgb}, ${isDark ? 0.9 : 0.6})`;
        ctx.beginPath();
        ctx.arc(verticalX, intersectY, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }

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
    <div className={styles.container}>
      <canvas ref={canvasRef} className={styles.canvas} />
    </div>
  );
}
