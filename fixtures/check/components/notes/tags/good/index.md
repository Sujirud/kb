---
title: ใช้องค์ประกอบได้ถูก
summary: tag ที่รู้จัก tag ลูกในองค์ประกอบของมัน และองค์ประกอบซ้อนกัน
---

{% callout type="tip" %}
ข้อความใน callout
{% /callout %}

{% steps %}
{% step title="ขั้นแรก" %}
ข้อความของขั้นแรก

{% callout %}
callout ซ้อนใน step
{% /callout %}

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

{% callout
   type="warning"
   title="opening tag หลายบรรทัด" %}
บรรทัดของ attribute ย่อหน้าได้
{% /callout %}

- tag ในรายการย่อหน้าเท่าข้อความของรายการ

  {% callout %}
  ข้อความใน callout
  {% /callout %}

- {% callout %}
  tag ต่อจากเครื่องหมายของรายการ
  {% /callout %}

> {% callout %}
> tag ใน blockquote
> {% /callout %}

- blockquote ในรายการ

  > {% callout %}
  > tag ใน blockquote ในรายการ
  > {% /callout %}
