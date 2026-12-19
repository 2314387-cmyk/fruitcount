package com.dnthach.fruitcount;

import android.content.Intent;
import android.os.Bundle;
import android.view.View;
import android.widget.TextView;
import android.widget.Toast;

import androidx.activity.EdgeToEdge;
import androidx.appcompat.app.AppCompatActivity;
import androidx.recyclerview.widget.LinearLayoutManager;
import androidx.recyclerview.widget.RecyclerView;

import com.dnthach.fruitcount.data.Analysis;
import com.dnthach.fruitcount.data.AnalysisRepo;
import com.dnthach.fruitcount.data.Plot;
import com.dnthach.fruitcount.util.Fruit;
import com.dnthach.fruitcount.util.Iso;
import com.dnthach.fruitcount.util.Ui;
import com.dnthach.fruitcount.view.AnalysisAdapter;
import com.google.android.material.appbar.MaterialToolbar;
import com.google.android.material.dialog.MaterialAlertDialogBuilder;
import com.google.firebase.firestore.ListenerRegistration;

import java.util.HashMap;
import java.util.Map;

/** Lịch sử phân tích lấy trực tiếp từ Firestore — gồm cả lần đếm trên web và trên app, tự cập nhật khi có lần mới. */
public class HistoryActivity extends AppCompatActivity {
    private AnalysisAdapter adapter;
    private ListenerRegistration reg;
    private TextView emptyText;
    private View progress;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        setContentView(R.layout.activity_history);
        Ui.applyInsets(findViewById(R.id.root));
        MaterialToolbar toolbar = findViewById(R.id.toolbar);
        toolbar.setNavigationOnClickListener(v -> finish());
        emptyText = findViewById(R.id.emptyText);
        progress = findViewById(R.id.progress);

        RecyclerView list = findViewById(R.id.list);
        list.setLayoutManager(new LinearLayoutManager(this));
        adapter = new AnalysisAdapter(new AnalysisAdapter.Listener() {
            @Override
            public void onOpen(Analysis a) {
                startActivity(new Intent(HistoryActivity.this, AnalysisDetailActivity.class)
                        .putExtra(AnalysisDetailActivity.EXTRA_ID, a.id));
            }

            @Override
            public void onLongPress(Analysis a) {
                confirmTrash(a);
            }
        });
        list.setAdapter(adapter);

        AnalysisRepo.loadPlots().addOnSuccessListener(plots -> {
            Map<String, String> names = new HashMap<>();
            for (Plot p : plots) names.put(p.id, p.label);
            adapter.setPlotNames(names);
        });
    }

    @Override
    protected void onStart() {
        super.onStart();
        reg = AnalysisRepo.listenAnalyses(items -> {
            progress.setVisibility(View.GONE);
            adapter.submit(items);
            emptyText.setVisibility(items.isEmpty() ? View.VISIBLE : View.GONE);
        }, e -> {
            progress.setVisibility(View.GONE);
            emptyText.setVisibility(View.VISIBLE);
            emptyText.setText("Không tải được lịch sử: " + e.getMessage());
        });
    }

    @Override
    protected void onStop() {
        super.onStop();
        if (reg != null) reg.remove();
        reg = null;
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        adapter.shutdown();
    }

    private void confirmTrash(Analysis a) {
        new MaterialAlertDialogBuilder(this)
                .setTitle("Chuyển vào thùng rác?")
                .setMessage(a.total + " " + Fruit.unit(a.mainCrop()) + " · " + Iso.pretty(a.createdAt)
                        + "\nKhôi phục được trong 30 ngày ở trang Thùng rác của FruitCount.")
                .setPositiveButton("Chuyển", (d, w) -> AnalysisRepo.trash(a.id)
                        .addOnFailureListener(e -> Toast.makeText(this, "Không chuyển được: " + e.getMessage(), Toast.LENGTH_LONG).show()))
                .setNegativeButton("Huỷ", null)
                .show();
    }
}
