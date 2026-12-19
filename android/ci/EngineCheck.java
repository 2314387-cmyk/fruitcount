package com.dnthach.fruitcount.ai;

import java.awt.BasicStroke;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.geom.Path2D;
import java.awt.image.BufferedImage;
import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import javax.imageio.ImageIO;

import ai.onnxruntime.OrtEnvironment;

/**
 * Kiểm tra bộ đếm Java (chạy trên điện thoại) bằng máy tính trong CI: chạy cùng các ảnh thử với máy chủ
 * và so số quả với ref.json (kết quả của backend/app/detector.py). Ghi ảnh có khung/viền để xem bằng mắt.
 * Chạy: java -cp out:onnxruntime.jar com.dnthach.fruitcount.ai.EngineCheck <thư mục models> <thư mục testdata> <thư mục ra>
 */
public class EngineCheck {
    static final class Img implements ImageSource {
        final BufferedImage im;

        Img(BufferedImage im) {
            this.im = im;
        }

        public int width() {
            return im.getWidth();
        }

        public int height() {
            return im.getHeight();
        }

        public int[] argb(int x, int y, int w, int h, int ow, int oh) {
            BufferedImage out = new BufferedImage(ow, oh, BufferedImage.TYPE_INT_RGB);
            Graphics2D g = out.createGraphics();
            g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
            g.drawImage(im, 0, 0, ow, oh, x, y, x + w, y + h, null);
            g.dispose();
            return out.getRGB(0, 0, ow, oh, null, 0, ow);
        }
    }

    public static void main(String[] a) throws Exception {
        File modelDir = new File(a[0]), testDir = new File(a[1]), outDir = new File(a[2]);
        outDir.mkdirs();
        String meta = new String(Files.readAllBytes(new File(modelDir, "models.json").toPath()), StandardCharsets.UTF_8);
        OrtEnvironment env = OrtEnvironment.getEnvironment();
        List<FruitModel> models = new ArrayList<>();
        Matcher mm = Pattern.compile("\"key\":\\s*\"(\\w+)\",\\s*\"file\":\\s*\"([\\w.]+)\",\\s*\"names\":\\s*\\{([^}]*)\\}").matcher(meta);
        int idx = 0;
        while (mm.find()) {
            Map<Integer, String> names = new LinkedHashMap<>();
            Matcher nm = Pattern.compile("\"(\\d+)\":\\s*\"([\\w]+)\"").matcher(mm.group(3));
            while (nm.find()) names.put(Integer.parseInt(nm.group(1)), nm.group(2));
            byte[] bytes = Files.readAllBytes(new File(modelDir, mm.group(2)).toPath());
            long t0 = System.currentTimeMillis();
            models.add(new FruitModel(env, bytes, mm.group(1), idx++, names, 4));
            System.out.println("nạp " + mm.group(2) + " " + names + " trong " + (System.currentTimeMillis() - t0) + " ms");
        }
        Engine engine = new Engine(models, null);
        String ref = new String(Files.readAllBytes(new File(testDir, "ref.json").toPath()), StandardCharsets.UTF_8);
        String[] crops = {"auto", "cacao", "hong", "dau", "carot"};
        int ok = 0, all = 0;
        double errSum = 0, refSum = 0;
        File[] files = testDir.listFiles((d, n) -> n.endsWith(".jpg"));
        java.util.Arrays.sort(files);
        StringBuilder report = new StringBuilder("ảnh\tloại\tJava\tmáy chủ\tms\n");
        for (File f : files) {
            BufferedImage im = ImageIO.read(f);
            Img src = new Img(im);
            for (String crop : crops) {
                Engine.Result r = engine.image(src, crop, null);
                int refTotal = refTotal(ref, f.getName(), crop);
                Map<String, Integer> cnt = new LinkedHashMap<>();
                int polys = 0;
                for (Det d : r.dets) {
                    cnt.merge(d.crop + "_" + d.ripeness, 1, Integer::sum);
                    if (d.poly != null) polys++;
                }
                all++;
                if (Math.abs(r.dets.size() - refTotal) <= Math.max(1, Math.round(refTotal * 0.05))) ok++;
                errSum += Math.abs(r.dets.size() - refTotal);
                refSum += refTotal;
                String line = f.getName() + "\t" + crop + "\t" + r.dets.size() + "\t" + refTotal + "\t" + r.ms
                        + "\t" + cnt + (polys > 0 ? " viền:" + polys : "") + " lượt:" + r.passes;
                System.out.println(line);
                report.append(line).append('\n');
                if (crop.equals("auto")) draw(im, r.dets, new File(outDir, "java_" + f.getName().replace(".jpg", ".png")));
            }
        }
        String sum = String.format("Khớp máy chủ (±5%%): %d/%d · sai số tổng %.1f%%", ok, all, refSum > 0 ? 100 * errSum / refSum : 0);
        System.out.println(sum);
        report.append(sum).append('\n');

        // video giả: quét ngang ảnh hồng (khung 360×360 trượt qua ảnh 640×640) → đếm mỗi quả một lần
        BufferedImage hong = ImageIO.read(new File(testDir, "hong.jpg"));
        List<FruitModel> subs = engine.modelsFor("hong");
        Engine.Result full = engine.image(new Img(hong.getSubimage(0, 140, 640, 360)), "hong", null);
        report.append("Video giả: ảnh cùng vùng (640×360) đếm ").append(full.dets.size()).append(" quả\n");
        int steps = 24;
        for (boolean merge : new boolean[]{false, true}) {
            Tracker tr = new Tracker(3);
            StringBuilder per = new StringBuilder();
            long t0 = System.currentTimeMillis();
            for (int i = 0; i < steps; i++) {
                int x = Math.round(i * (hong.getWidth() - 360) / (float) (steps - 1));
                BufferedImage fr = hong.getSubimage(x, 140, 360, 360);
                List<Det> ds = engine.frame(new Img(fr), subs, "hong", merge);
                int before = tr.rawIds();
                tr.update(ds, i);
                per.append(ds.size()).append("+").append(tr.rawIds() - before).append(' ');
            }
            String vid = "Video giả (gộp khung trùng: " + merge + "): đếm " + tr.counted(2).size() + " (≥2 khung) / " + tr.counted(3).size()
                    + " (≥3 khung), " + tr.rawIds() + " mã · " + (System.currentTimeMillis() - t0) + " ms\n  mỗi khung (số khung + mã mới): " + per;
            System.out.println(vid);
            report.append(vid).append('\n');
        }
        Files.write(new File(outDir, "engine_check.txt").toPath(), report.toString().getBytes(StandardCharsets.UTF_8));
    }

    static int refTotal(String ref, String file, String crop) {
        int i = ref.indexOf("\"" + file + "\"");
        if (i < 0) return -1;
        Matcher m = Pattern.compile("\"" + crop + "\":\\s*\\{\"total\":\\s*(\\d+)").matcher(ref);
        return m.find(i) ? Integer.parseInt(m.group(1)) : -1;
    }

    static void draw(BufferedImage im, List<Det> dets, File out) throws Exception {
        BufferedImage c = new BufferedImage(im.getWidth(), im.getHeight(), BufferedImage.TYPE_INT_RGB);
        Graphics2D g = c.createGraphics();
        g.drawImage(im, 0, 0, null);
        g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
        g.setStroke(new BasicStroke(2f, BasicStroke.CAP_ROUND, BasicStroke.JOIN_ROUND, 1f, new float[]{2f, 5f}, 0f));
        for (Det d : dets) {
            g.setColor("chin".equals(d.ripeness) ? new Color(240, 127, 50) : "hong".equals(d.ripeness) ? new Color(192, 119, 146) : new Color(134, 184, 80));
            if (d.poly != null) {
                Path2D p = new Path2D.Float();
                p.moveTo(d.poly[0], d.poly[1]);
                for (int i = 2; i < d.poly.length; i += 2) p.lineTo(d.poly[i], d.poly[i + 1]);
                p.closePath();
                g.draw(p);
            } else {
                g.drawOval(Math.round(d.x1), Math.round(d.y1), Math.round(d.w()), Math.round(d.h()));
            }
        }
        g.dispose();
        ImageIO.write(c, "png", out);
    }
}
