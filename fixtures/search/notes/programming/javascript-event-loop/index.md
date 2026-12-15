---
title: Event loop ของ JavaScript
summary: JavaScript รันโค้ดทีละงานบนเธรดเดียว event loop หยิบ callback จากคิว microtask และคิว task มารันเมื่อ call stack ว่าง
tags: [javascript]
---

JavaScript ในเบราว์เซอร์และใน Node.js รันโค้ดของเราบนเธรดเดียว งานที่รอนาน เช่น จับเวลา อ่านไฟล์ หรือโหลดข้อมูลจากเครือข่าย จึงไม่รอให้เสร็จ แต่ฝาก callback ไว้ แล้ว event loop จะเรียก callback นั้นเมื่อถึงเวลา

## ส่วนประกอบ

- **call stack** ฟังก์ชันที่กำลังทำงานอยู่
- **คิว task** (บางที่เรียก macrotask) callback จาก `setTimeout`, เหตุการณ์คลิก, ข้อความจาก `postMessage`
- **คิว microtask** callback ของ Promise (`then`, `await`) และ `queueMicrotask`

## กติกาของแต่ละรอบ

1. หยิบ task หนึ่งตัวมารันจน call stack ว่าง
2. รัน microtask ทั้งหมดที่มี รวมถึงตัวที่เพิ่มเข้ามาระหว่างนั้น
3. ถ้าถึงเวลา เบราว์เซอร์วาดหน้าจอใหม่
4. กลับไปข้อ 1

```js
console.log('1');
setTimeout(() => console.log('4'), 0);
Promise.resolve().then(() => console.log('3'));
console.log('2');
// พิมพ์ 1 2 3 4
```

`setTimeout(..., 0)` ไม่ได้แปลว่าทันที แต่แปลว่าเข้าคิว task ซึ่งต้องรอ microtask ทั้งหมดก่อน

## ผลที่ตามมา

- โค้ดที่คำนวณนานบล็อกทุกอย่าง หน้าเว็บค้างเพราะวาดใหม่ไม่ได้ งานหนักควรย้ายไป Web Worker
- microtask ที่สร้าง microtask ต่อไปเรื่อยๆ ทำให้หน้าเว็บค้างได้เหมือนกัน

## ใน Node.js

event loop ของ Node.js (จาก libuv) แบ่งเป็นช่วง เช่น timers, poll และ check (`setImmediate`) ส่วน `process.nextTick` รันก่อน microtask ของ Promise
