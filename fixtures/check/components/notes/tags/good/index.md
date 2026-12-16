---
title: ใช้องค์ประกอบได้ถูก
summary: tag ที่รู้จัก tag ลูกในองค์ประกอบของมัน และองค์ประกอบซ้อนกัน
---

{% infobox type="tip" %}
ข้อความใน infobox
{% /infobox %}

{% steps %}
{% step title="ขั้นแรก" %}
ข้อความของขั้นแรก

{% infobox %}
infobox ซ้อนใน step
{% /infobox %}

{% hint %}
คำใบ้
{% /hint %}
{% /step %}
{% /steps %}

แผนภาพเป็น code fence:

```mermaid
graph LR
A --> B
```

tag ใน code fence เป็นข้อความธรรมดา:

```jinja
{% steps %}{% stpe %}
```

{% infobox
   type="warning"
   title="opening tag หลายบรรทัด" %}
บรรทัดของ attribute ย่อหน้าได้
{% /infobox %}

- tag ในรายการย่อหน้าเท่าข้อความของรายการ

  {% infobox %}
  ข้อความใน infobox
  {% /infobox %}

- {% infobox %}
  tag ต่อจากเครื่องหมายของรายการ
  {% /infobox %}

> {% infobox %}
> tag ใน blockquote
> {% /infobox %}

- blockquote ในรายการ

  > {% infobox %}
  > tag ใน blockquote ในรายการ
  > {% /infobox %}
