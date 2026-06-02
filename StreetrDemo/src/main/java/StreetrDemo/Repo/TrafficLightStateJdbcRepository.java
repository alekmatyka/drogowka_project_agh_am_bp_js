package StreetrDemo.Repo;

import DataModel.TrafficLightState;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.util.List;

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
}
