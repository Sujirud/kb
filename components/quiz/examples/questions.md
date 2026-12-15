{% quiz %}
{% question id="k3n8w2" %}
ทำไม TCP ต้องมีข้อความที่ 3 ใน handshake?

- [ ] เพื่อให้ส่งข้อมูลได้เร็วขึ้น
- [x] เพื่อยืนยันว่า client ได้รับเลขลำดับของ server แล้ว
- [ ] เพื่อบอก server ว่า client พร้อมปิดการเชื่อมต่อ

{% explain %}
ถ้าไม่มีข้อความนี้ server จะไม่รู้ว่าเลขลำดับของตัวเองไปถึง client หรือยัง
{% /explain %}
{% /question %}

{% question id="p5d9x4" %}
ถ้า client ส่ง SYN ด้วย `seq=100` แล้ว server ตอบ SYN-ACK ค่า `ack` ในคำตอบคือเท่าไร?

- [ ] `100`
- [x] `101`
- [ ] ค่าสุ่มที่ server เลือกเอง
{% /question %}
{% /quiz %}
