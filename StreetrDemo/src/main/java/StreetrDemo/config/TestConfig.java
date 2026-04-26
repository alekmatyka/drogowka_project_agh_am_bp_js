package StreetrDemo.config;

import DataModel.CarPosition;
import StreetrDemo.Repo.CarPositionJdbcRepository;
import StreetrDemo.service.TestSimulationService;
import jakarta.annotation.PostConstruct;
import org.springframework.context.annotation.Configuration;

import java.time.Instant;
import java.util.Arrays;
import java.util.UUID;

@Configuration
public class TestConfig {

    private final CarPositionJdbcRepository carPositionJdbcRepository;
    private final TestSimulationService testSimulationService;

    public TestConfig(CarPositionJdbcRepository carPositionJdbcRepository, TestSimulationService testSimulationService) {
        this.carPositionJdbcRepository = carPositionJdbcRepository;
        this.testSimulationService = testSimulationService;
    }

    @PostConstruct
    public void init() {
        System.out.println("TEST CONFIG");
        CarPosition carPosition = new CarPosition(
                UUID.randomUUID(),
                1,
                Instant.now(),
                1.0,
                1.0,
                1.0
        );

        carPositionJdbcRepository.batchInsert(Arrays.asList(carPosition));


        System.out.println("TEST CONFIG");
        testSimulationService.runTestSimulation();
        System.out.println("END OF SIMULATION");
    }
}
