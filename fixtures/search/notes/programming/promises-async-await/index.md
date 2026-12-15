---
title: Promise และ async/await
summary: Promise แทนค่าที่จะได้ในอนาคต ส่วน async/await ทำให้โค้ดแบบ asynchronous อ่านเป็นลำดับเหมือนโค้ดปกติ
tags: [javascript]
---

Promise คืออ็อบเจกต์ที่แทนผลของงานที่ยังไม่เสร็จ มีสามสถานะ: `pending` กำลังรอ, `fulfilled` สำเร็จพร้อมค่า และ `rejected` ล้มเหลวพร้อมเหตุผล เปลี่ยนสถานะได้ครั้งเดียว

```js
fetch('/api/notes')
  .then((res) => res.json())
  .then((notes) => render(notes))
  .catch((error) => showError(error));
```

## async/await

ฟังก์ชันที่ประกาศด้วย `async` คืน Promise เสมอ และข้างในใช้ `await` รอผลของ Promise ได้ โค้ดเดิมเขียนใหม่ได้แบบนี้

```js
async function loadNotes() {
  try {
    const res = await fetch('/api/notes');
    render(await res.json());
  } catch (error) {
    showError(error);
  }
}
```

`await` ไม่ได้หยุดทั้งโปรแกรม แค่พักฟังก์ชันนี้ไว้ แล้วทำงานต่อเป็น microtask เมื่อ Promise เสร็จ

## รอหลายงานพร้อมกัน

`await` ทีละบรรทัดทำให้งานที่ไม่ขึ้นต่อกันรอกันโดยไม่จำเป็น

```js
const [user, notes] = await Promise.all([getUser(), getNotes()]);
```

| ฟังก์ชัน | สำเร็จเมื่อ |
| --- | --- |
| `Promise.all` | ทุกตัวสำเร็จ ล้มทันทีที่ตัวใดล้ม |
| `Promise.allSettled` | ทุกตัวจบ ไม่ว่าสำเร็จหรือล้ม |
| `Promise.race` | ตัวแรกที่จบ |
| `Promise.any` | ตัวแรกที่สำเร็จ |

## ข้อผิดพลาดที่เจอบ่อย

- ลืม `await` ได้ Promise แทนค่า และ error หลุดไปโดยไม่มีใครจับ
- ใช้ `forEach` กับ async callback ซึ่งไม่รอ ใช้ `for...of` หรือ `Promise.all` แทน
