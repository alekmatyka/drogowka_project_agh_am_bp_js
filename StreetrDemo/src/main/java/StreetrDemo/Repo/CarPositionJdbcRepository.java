package StreetrDemo.Repo;

import DataModel.CarPosition;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.util.List;
import java.util.UUID;

@Repository
public class CarPositionJdbcRepository {

    private final JdbcTemplate jdbcTemplate;

    public CarPositionJdbcRepository(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    public void batchInsert(List<CarPosition> data) {
        String sql = """
            INSERT INTO car_position (simulation_id, car_id, time, x, y, speed, length)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        """;

        jdbcTemplate.batchUpdate(sql, data, 1000, (ps, cp) -> {
            ps.setObject(1, cp.getSimulationId());
            ps.setInt(2, cp.getCarId());
            ps.setTimestamp(3, Timestamp.from(cp.getTime()));
            ps.setDouble(4, cp.getX());
            ps.setDouble(5, cp.getY());
            ps.setDouble(6, cp.getSpeed());
            ps.setDouble(7,cp.getLength());
        });
    }

    public void streamSimulation(UUID simulationId, org.springframework.jdbc.core.RowCallbackHandler handler) {
        String sql = """
            SELECT time, car_id, x, y, speed, length
            FROM car_position
            WHERE simulation_id = ?
            ORDER BY time
        """;

        jdbcTemplate.query(sql, handler, simulationId);
    }
}
