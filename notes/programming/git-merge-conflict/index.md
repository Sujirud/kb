---
title: แก้ merge conflict ใน git
summary: conflict เกิดเมื่อสอง branch แก้บรรทัดเดียวกัน git หยุดรอให้เราเลือกเนื้อหาเองระหว่างเครื่องหมายที่ใส่ไว้ในไฟล์
tags: [git]
---

git รวมงานเองได้เมื่อสอง branch แก้คนละส่วนของไฟล์ แต่ถ้าแก้บรรทัดเดียวกัน หรือฝั่งหนึ่งลบไฟล์ที่อีกฝั่งแก้ git ตัดสินใจแทนไม่ได้ จึงหยุดและให้เราแก้

## หน้าตาของ conflict

```text
<<<<<<< HEAD
const timeout = 30;
=======
const timeout = 60;
>>>>>>> feature
```

ส่วนบนคือของ branch ปัจจุบัน ส่วนล่างคือของ branch ที่กำลังรวมเข้ามา เราแก้ให้เหลือแบบที่ต้องการ แล้วลบเครื่องหมายทั้งสามบรรทัดออก

{% callout type="tip" %}
ถ้าจะเอาทั้งไฟล์จากฝั่งเดียว ไม่ต้องแก้ทีละบรรทัด `git checkout --ours <ไฟล์>` เอาของ branch ปัจจุบัน และ `git checkout --theirs <ไฟล์>` เอาของ branch ที่รวมเข้ามา ระหว่าง rebase สองคำนี้สลับความหมายกัน
{% /callout %}

## ขั้นตอน

แผนภาพนี้สรุปขั้นตอนข้างล่าง ให้สังเกตว่าเราวนแก้ทีละไฟล์จนไม่เหลือไฟล์ที่ conflict แล้วจึงจบการ merge

```mermaid
flowchart TD
start["git merge feature"] --> conflict{"มี conflict?"}
conflict -->|ไม่มี| done["git รวมเสร็จเอง"]
conflict -->|มี| status["git status ดูไฟล์ที่ conflict"]
status --> edit["แก้ไฟล์และลบเครื่องหมาย"]
edit --> add["git add ไฟล์นั้น"]
add --> more{"ยังเหลือไฟล์ที่ conflict?"}
more -->|เหลือ| edit
more -->|ไม่เหลือ| finish["git merge --continue"]
```

1. `git status` ดูว่าไฟล์ไหนมี conflict
2. แก้ทีละไฟล์ จะแก้ในโปรแกรมแก้โค้ดหรือใช้ `git mergetool` ก็ได้
3. `git add <ไฟล์>` เพื่อบอกว่าแก้เสร็จแล้ว
4. `git merge --continue` หรือ `git commit`

ถ้าอยากเริ่มใหม่ `git merge --abort` พาทุกอย่างกลับไปก่อนเริ่ม merge ระหว่าง rebase ก็แก้แบบเดียวกัน แต่จบด้วย `git rebase --continue`

{% callout type="warning" title="abort อาจคืนงานที่ยังไม่ commit ไม่ได้" %}
ถ้าเริ่ม merge ตอนมีไฟล์ที่แก้ค้างไว้ `git merge --abort` อาจคืนไฟล์เหล่านั้นเป็นแบบเดิมไม่ได้ เก็บงานที่ค้างไว้ก่อน merge แล้วค่อยเอากลับมาเมื่อ merge เสร็จ

```bash
git stash
git merge feature
git stash pop
```
{% /callout %}

## ลด conflict ตั้งแต่ต้น

- ดึงงานจาก `main` เข้ามาบ่อยๆ อย่าปล่อย branch ไว้นาน
- commit ให้เล็กและทำทีละเรื่อง
- ตกลงรูปแบบโค้ดและใช้ formatter เดียวกัน เพื่อไม่ให้การจัดช่องว่างกลายเป็น conflict
- เปิด `git config rerere.enabled true` ให้ git จำวิธีแก้ conflict เดิมแล้วใช้ซ้ำ

## ทบทวน

{% quiz %}
{% question id="xvxcw5" %}
ถ้าจะเก็บค่า 60 ต้องลบบรรทัดไหนบ้าง?

```text
<<<<<<< HEAD
const timeout = 30;
=======
const timeout = 60;
>>>>>>> feature
```

- [x] `<<<<<<< HEAD`
- [x] `const timeout = 30;`
- [x] `=======`
- [ ] `const timeout = 60;`
- [x] `>>>>>>> feature`

{% explain %}
เครื่องหมายทั้งสามบรรทัดต้องออกทั้งหมด และเหลือแค่เนื้อหาที่เลือก ไฟล์ที่ยังมีเครื่องหมายค้างอยู่จะถูก commit ไปทั้งอย่างนั้น เพราะ git ไม่ตรวจให้
{% /explain %}
{% /question %}

{% question id="th3duc" %}
แก้ conflict ในไฟล์หนึ่งเสร็จแล้ว คำสั่งใดบอก git ว่าไฟล์นั้นพร้อม?

- [ ] `git status`
- [x] `git add <ไฟล์>`
- [ ] `git merge --abort`
{% /question %}
{% /quiz %}

{% flashcards %}
{% card id="wos3wh" %}
คำสั่งใดยกเลิก merge ที่มี conflict แล้วพากลับไปก่อนเริ่ม
{% back %}
`git merge --abort`
{% /back %}
{% /card %}

{% card id="whepe5" %}
แก้ conflict ระหว่าง rebase เสร็จแล้ว ไปต่อด้วยคำสั่งใด
{% back %}
`git add` ไฟล์ที่แก้ แล้ว `git rebase --continue`
{% /back %}
{% /card %}

{% card id="whvs5b" %}
ระหว่าง merge `--ours` หมายถึงฝั่งไหน
{% back %}
branch ปัจจุบัน ส่วน `--theirs` คือ branch ที่กำลังรวมเข้ามา
{% /back %}
{% /card %}

{% card id="5p0s2o" %}
ตั้งค่าใดทำให้ git จำวิธีแก้ conflict เดิมแล้วใช้ซ้ำ
{% back %}
`git config rerere.enabled true`
{% /back %}
{% /card %}
{% /flashcards %}
