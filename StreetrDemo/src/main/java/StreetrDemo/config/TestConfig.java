package StreetrDemo.config;

import DataModel.CarPosition;
import StreetrDemo.Repo.CarPositionJdbcRepository;
import StreetrDemo.service.TestJsonExportService;
import StreetrDemo.service.TestSimulationService;
import jakarta.annotation.PostConstruct;
import org.geotools.api.referencing.FactoryException;
import org.geotools.api.referencing.NoSuchAuthorityCodeException;
import org.geotools.api.referencing.crs.CoordinateReferenceSystem;
import org.geotools.api.referencing.operation.MathTransform;
import org.geotools.api.referencing.operation.TransformException;
import org.geotools.geometry.jts.JTS;
import org.geotools.referencing.CRS;
import org.locationtech.jts.geom.Coordinate;
import org.springframework.context.annotation.Configuration;

import java.time.Instant;
import java.util.Arrays;
import java.util.UUID;

@Configuration
public class TestConfig {

    private final CarPositionJdbcRepository carPositionJdbcRepository;
    private final TestSimulationService testSimulationService;
    private final TestJsonExportService testJsonExportService;

    public TestConfig(CarPositionJdbcRepository carPositionJdbcRepository, TestSimulationService testSimulationService, TestJsonExportService testJsonExportService) {
        this.carPositionJdbcRepository = carPositionJdbcRepository;
        this.testSimulationService = testSimulationService;
        this.testJsonExportService = testJsonExportService;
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
                1.0,
                1.0
        );

        carPositionJdbcRepository.batchInsert(Arrays.asList(carPosition));


        System.out.println("TEST CONFIG");
//        UUID uuid =  testSimulationService.runTestSimulation();
//        testJsonExportService.exportSimulation(uuid);
        System.out.println("END OF SIMULATION");
    }
}
