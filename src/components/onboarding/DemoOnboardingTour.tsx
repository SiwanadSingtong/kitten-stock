'use client';

import { driver, type DriveStep } from 'driver.js';
import 'driver.js/dist/driver.css';
import React, { useEffect, useRef } from 'react';
import { useInventory } from '@/context/InventoryContext';

const DEMO_TOUR_HIDE_KEY = 'kitten_stock_demo_tour_hide_v1';

interface TourStepDef {
  selector?: string;
  title: string;
  description: string;
  side?: 'top' | 'right' | 'bottom' | 'left';
  align?: 'start' | 'center' | 'end';
}

const DEMO_TOUR_STEPS: TourStepDef[] = [
  {
    title: 'ยินดีต้อนรับสู่ Kitten Stock (Local Demo)',
    description:
      'ระบบจัดการสต็อกสินค้าหลายคลัง พร้อมข้อมูลตัวอย่างให้ทดลองใช้งานได้ทันที — มาดูจุดสำคัญแต่ละส่วนกันสั้นๆ ครับ',
  },
  {
    selector: '[data-tour="inventory-switcher"]',
    title: 'สลับคลังสินค้าได้หลายคลัง',
    description:
      'กดตรงนี้เพื่อสลับระหว่างคลังหน้าร้าน คลังออนไลน์ หรือสร้างคลังใหม่ได้ โดยแยกสินค้า สต็อก และสิทธิ์สมาชิกออกจากกัน',
    side: 'right',
    align: 'start',
  },
  {
    selector: '[data-tour="quick-search"]',
    title: 'ค้นหาด่วนทั้งระบบ (Ctrl + K)',
    description:
      'พิมพ์ชื่อสินค้า, SKU หรือสลับหน้าได้ทันทีจากทุกหน้าในแอปด้วยคีย์ลัด Ctrl + K',
    side: 'right',
    align: 'start',
  },
  {
    selector: '[data-tour="sidebar-nav"]',
    title: 'เมนูจัดการสต็อกครบวงจร',
    description:
      'จัดการรายการสินค้า, บันทึกรับเข้า–เบิกออก, ตรวจนับสต็อก, หมวดหมู่, คู่ค้า และการตั้งค่าสมาชิกได้จากแถบนี้',
    side: 'right',
    align: 'center',
  },
  {
    selector: '[data-tour="overview-kpi"]',
    title: 'สรุปสถานะคลังแบบเรียลไทม์',
    description:
      'ดูมูลค่าสต็อกรวม จำนวน SKU สินค้าใกล้หมด/หมดสต็อก และความเคลื่อนไหวล่าสุดได้ทันทีจากหน้าภาพรวม',
    side: 'bottom',
    align: 'center',
  },
  {
    selector: '[data-tour="theme-toggle"]',
    title: 'สลับโหมดสว่าง / มืด',
    description:
      'เลือกโหมดสีที่สบายตาได้ตลอดเวลา พร้อมปุ่มออกจากระบบด้านข้างเพื่อสลับไปสมัครสมาชิกเชื่อมต่อ Supabase',
    side: 'top',
    align: 'end',
  },
];

function isElementVisible(selector: string): HTMLElement | null {
  const candidates = document.querySelectorAll<HTMLElement>(selector);
  for (const el of candidates) {
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      return el;
    }
  }
  return null;
}

export const DemoOnboardingTour: React.FC = () => {
  const { isInitialized, localGuestMode, authUser } = useInventory();
  const startedRef = useRef(false);
  const dontShowAgainRef = useRef(false);
  const driverRef = useRef<ReturnType<typeof driver> | null>(null);

  useEffect(() => {
    if (!isInitialized) return;

    // Reset trigger guard whenever user leaves Local Demo mode so re-entering triggers again
    if (!localGuestMode || authUser) {
      startedRef.current = false;
      driverRef.current?.destroy();
      driverRef.current = null;
      return;
    }

    if (startedRef.current) return;

    try {
      if (localStorage.getItem(DEMO_TOUR_HIDE_KEY) === '1') {
        return;
      }
    } catch {
      // ignore storage access errors
    }

    dontShowAgainRef.current = false;

    const timer = window.setTimeout(() => {
      if (startedRef.current) return;
      const steps: DriveStep[] = [];

      for (const def of DEMO_TOUR_STEPS) {
        if (!def.selector) {
          steps.push({
            popover: {
              title: def.title,
              description: def.description,
              align: 'center',
            },
          });
          continue;
        }
        const el = isElementVisible(def.selector);
        if (el) {
          steps.push({
            element: el,
            popover: {
              title: def.title,
              description: def.description,
              side: def.side ?? 'bottom',
              align: def.align ?? 'center',
            },
          });
        }
      }

      if (steps.length === 0) return;

      startedRef.current = true;

      const driverObj = driver({
        showProgress: true,
        allowClose: true,
        animate: true,
        smoothScroll: true,
        stagePadding: 6,
        stageRadius: 10,
        overlayOpacity: 0.55,
        popoverClass: 'ks-driver-popover',
        nextBtnText: 'ถัดไป →',
        prevBtnText: '← ย้อนกลับ',
        doneBtnText: 'เริ่มใช้งานเลย',
        progressText: '{{current}} / {{total}}',
        steps,
        onPopoverRender: (popover) => {
          const existing = popover.wrapper.querySelector('.ks-driver-dont-show');
          if (existing) existing.remove();

          const row = document.createElement('div');
          row.className = 'ks-driver-dont-show';

          const label = document.createElement('label');
          label.className = 'ks-driver-checkbox';

          const checkbox = document.createElement('input');
          checkbox.type = 'checkbox';
          checkbox.checked = dontShowAgainRef.current;
          checkbox.addEventListener('change', () => {
            dontShowAgainRef.current = checkbox.checked;
            try {
              if (checkbox.checked) {
                localStorage.setItem(DEMO_TOUR_HIDE_KEY, '1');
              } else {
                localStorage.removeItem(DEMO_TOUR_HIDE_KEY);
              }
            } catch {
              // ignore storage errors
            }
          });

          const text = document.createElement('span');
          text.textContent = 'ไม่ต้องแสดงอีก';

          label.appendChild(checkbox);
          label.appendChild(text);
          row.appendChild(label);

          popover.wrapper.insertBefore(row, popover.footer);
        },
        onDestroyed: () => {
          driverRef.current = null;
          try {
            if (dontShowAgainRef.current) {
              localStorage.setItem(DEMO_TOUR_HIDE_KEY, '1');
            }
          } catch {
            // ignore storage errors
          }
        },
      });

      driverRef.current = driverObj;
      driverObj.drive();
    }, 350);

    return () => {
      window.clearTimeout(timer);
      driverRef.current?.destroy();
      driverRef.current = null;
    };
  }, [isInitialized, localGuestMode, authUser]);

  return null;
};
