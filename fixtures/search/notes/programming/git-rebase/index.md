---
title: git rebase
summary: rebase ย้ายชุด commit ไปต่อบนฐานใหม่ทำให้ประวัติเป็นเส้นตรง ต่างจาก merge ที่เก็บประวัติจริงไว้และสร้าง merge commit
tags: [git]
---

สมมติแตก branch `feature` ออกจาก `main` แล้วระหว่างนั้นมีคนเพิ่ม commit ใน `main` การรวมงานทำได้สองแบบ

```sh
git switch feature
git rebase main     # ย้าย commit ของ feature ไปต่อท้าย main ล่าสุด
```

rebase นำ commit ของเราออกมาทีละตัว แล้วสร้างใหม่บนปลาย `main` commit ที่ได้มีเนื้อหาเหมือนเดิมแต่เป็นคนละ commit (ค่าแฮชเปลี่ยน)

## เทียบกับ merge

| | merge | rebase |
| --- | --- | --- |
| ประวัติ | เก็บตามจริง แตกกิ่งและรวม | เป็นเส้นตรง อ่านง่าย |
| commit เดิม | ไม่เปลี่ยน | ถูกสร้างใหม่ |
| commit เพิ่ม | merge commit หนึ่งตัว | ไม่มี |
| conflict | แก้ครั้งเดียว | อาจต้องแก้ทีละ commit |

## interactive rebase

```sh
git rebase -i HEAD~3
```

เปิดรายการ commit สามตัวล่าสุดให้แก้ก่อนส่งงาน: `squash` หรือ `fixup` รวม commit, `reword` แก้ข้อความ, `drop` ทิ้ง และสลับลำดับได้ด้วยการย้ายบรรทัด

## กฎข้อเดียวที่ต้องจำ

อย่า rebase commit ที่ push ขึ้นไปแล้วและคนอื่นอาจต่องานจากมัน เพราะประวัติของเขาจะไม่ตรงกับของเรา ถ้าเป็น branch ของเราคนเดียว หลัง rebase ให้ push ด้วย

```sh
git push --force-with-lease
```

ซึ่งปลอดภัยกว่า `--force` เพราะจะไม่ทับถ้ามีคนอื่น push เพิ่มเข้ามาระหว่างนั้น

ระหว่าง rebase ถ้าเจอ conflict ให้แก้ไฟล์ แล้ว `git add` ตามด้วย `git rebase --continue` หรือยกเลิกทั้งหมดด้วย `git rebase --abort`
