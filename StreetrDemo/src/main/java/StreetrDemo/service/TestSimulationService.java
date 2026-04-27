package StreetrDemo.service;

import DataModel.CarPosition;
import DataModel.StreetModel;
import SimulationBackend.SimulationEngine;
import StreetrDemo.Repo.CarPositionJdbcRepository;
import org.geotools.api.referencing.FactoryException;
import org.springframework.stereotype.Service;
import util.StreetModelBuilder;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Service
public class TestSimulationService {
    private final CarPositionJdbcRepository carPositionJdbcRepository;
    private StreetModelBuilder modelBuilder;


    public TestSimulationService(CarPositionJdbcRepository carPositionJdbcRepository) {
        this.carPositionJdbcRepository = carPositionJdbcRepository;
        try {
            this.modelBuilder = new StreetModelBuilder();
        } catch (FactoryException e) {
            throw new RuntimeException(e);
        }
    }


    public UUID runTestSimulation(){

        StreetModel model = modelBuilder.buildFromFile("src/main/resources/nawojki.geojson");
        System.out.println(model.getNodes().size());
        SimulationEngine simulation = null;

        try {
             simulation = new SimulationEngine(UUID.randomUUID(), model.getNodes(),
                    20.0, 10, 1.0);
        } catch (FactoryException e){
            e.printStackTrace();
            return null;
        }

        System.out.println("UUID: "+simulation.getUuid());
        List<CarPosition> batch = new ArrayList<>();
        System.out.println(simulation.getCars().size());

        for(int i = 0; i<100; i++){
            simulation.updateSimulation();
            batch.addAll(simulation.getSnapshot(i));
//            System.out.println(batch.size());
            if(batch.size()>1000){
                carPositionJdbcRepository.batchInsert(batch);
                batch.clear();
            }

        }
        if(!batch.isEmpty()){
            carPositionJdbcRepository.batchInsert(batch);
        }
        batch.clear();

        return simulation.getUuid();
    }
}
