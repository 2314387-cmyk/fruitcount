package com.dnthach.fruitcount.data;

/** Một lô trong vườn (users/{uid}/plots), tên vườn lấy từ users/{uid}/farms. */
public class Plot {
    public final String id;
    public final String farmId;
    public final String label;
    public final String crop;

    public Plot(String id, String farmId, String label, String crop) {
        this.id = id;
        this.farmId = farmId;
        this.label = label;
        this.crop = crop;
    }

    @Override
    public String toString() {
        return label;
    }
}
