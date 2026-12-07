"""Ánh xạ tên lớp của model -> (loại quả, độ chín).

Quy ước đặt tên lớp khi huấn luyện:  <loai>_<trang_thai>
  loai       : cacao | hong | dau
  trang_thai : chin | chua_chin | gd1 | gd2 | gd3 | hong (quả hỏng)
Ví dụ: cacao_gd2, cacao_chin, cacao_hong, hong_chin, hong_chua_chin, dau_chin, dau_chua_chin
"""
CROPS = {"cacao": "Ca cao", "hong": "Hồng giòn", "dau": "Dâu tây"}
RIPENESS = {"chin": "Chín", "chua_chin": "Chưa chín", "hong": "Hỏng"}


def parse_class(name: str) -> dict:
    n = name.lower().strip()
    crop, _, state = n.partition("_")
    if crop not in CROPS:
        return {"crop": crop or "khac", "ripeness": "chua_ro", "stage": None}
    stage = None
    if state.startswith("gd") and state[2:].isdigit():
        stage, ripeness = int(state[2:]), "chua_chin"
    elif state in ("chua_chin", "unripe", "xanh"):
        ripeness = "chua_chin"
    elif state in ("chin", "ripe"):
        ripeness = "chin"
    elif state in ("hong", "damaged", "abortion"):
        ripeness = "hong"
    else:
        ripeness = "chua_ro"
    return {"crop": crop, "ripeness": ripeness, "stage": stage}
