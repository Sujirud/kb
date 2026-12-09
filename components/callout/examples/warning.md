{% callout type="warning" title="push ทับประวัติ" %}
`git push --force` เขียนทับ commit บน remote ที่คนอื่นอาจดึงไปแล้ว ใช้แบบนี้แทน ซึ่งไม่ยอม push ถ้า remote มี commit ที่เรายังไม่เห็น

```bash
git push --force-with-lease
```
{% /callout %}
