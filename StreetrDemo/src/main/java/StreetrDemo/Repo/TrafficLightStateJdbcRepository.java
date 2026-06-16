package StreetrDemo.Repo;

import DataModel.TrafficLightState;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.sql.Array;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Repository
public class TrafficLightStateJdbcRepository {
    private final JdbcTemplate jdbcTemplate;

    public TrafficLightStateJdbcRepository(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    public void batchInsert(List<TrafficLightState> data) {

        String sql = """
            INSERT INTO traffic_light_state (
                simulation_id,
                time,
                x,
                y,
                xg,
                yg
            )
            VALUES (?, ?, ?, ?, ?, ?)
            """;

        jdbcTemplate.batchUpdate(sql, data, 1000, (ps, tls) -> {

            ps.setObject(1, tls.getSimulationId());
            ps.setTimestamp(2, Timestamp.from(tls.getTime()));
            ps.setDouble(3, tls.getX());
            ps.setDouble(4, tls.getY());

            Double[] dirX =
                    tls.getGreenDirectionX().toArray(new Double[0]);
            ps.setArray(
                    5,
                    ps.getConnection().createArrayOf("float8", dirX)
            );

            Double[] dirY =
                    tls.getGreenDirectionY().toArray(new Double[0]);
            ps.setArray(
                    6,
                    ps.getConnection().createArrayOf("float8", dirY)
            );
        });
    }

    public void streamSimulation(UUID simulationId, org.springframework.jdbc.core.RowCallbackHandler handler) {
        String sql = """
            SELECT time, x, y, xg, yg
            FROM traffic_light_state
            WHERE simulation_id = ?
            ORDER BY time
        """;

        jdbcTemplate.query(sql, handler, simulationId);
    }

    public List<TrafficLightState> findBySimulationId(UUID simulationId) {
        List<TrafficLightState> states = new ArrayList<>();
        String sql = """
            SELECT time, x, y, xg, yg
            FROM traffic_light_state
            WHERE simulation_id = ?
            ORDER BY time
        """;

        jdbcTemplate.query(sql, rs -> {
            try {
                states.add(new TrafficLightState(
                        simulationId,
                        rs.getTimestamp("time").toInstant(),
                        rs.getDouble("x"),
                        rs.getDouble("y"),
                        toDoubleList(rs.getArray("xg")),
                        toDoubleList(rs.getArray("yg"))
                ));
            } catch (SQLException e) {
                throw new RuntimeException(e);
            }
        }, simulationId);

        return states;
    }

    private List<Double> toDoubleList(Array array) throws SQLException {
        if (array == null) return List.of();
        Object value = array.getArray();
        if (!(value instanceof Object[] items)) return List.of();

        List<Double> result = new ArrayList<>(items.length);
        for (Object item : items) {
            if (item instanceof Number number) {
                result.add(number.doubleValue());
            }
        }
        return result;
    }
}
