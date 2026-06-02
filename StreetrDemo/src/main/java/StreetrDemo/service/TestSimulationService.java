package StreetrDemo.service;

import DataModel.CarPosition;
import DataModel.StreetModel;
import DataModel.TrafficLightState;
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

        StreetModel model = modelBuilder.buildFromFile("nawojki_lights.geojson");
        System.out.println(model.getNodes().size());
        SimulationEngine simulation = null;

        try {
             simulation = new SimulationEngine(UUID.randomUUID(), model.getNodes(),
                     1.0, 100, 1.0);
        } catch (FactoryException e){
            e.printStackTrace();
            return null;
        }

        System.out.println("UUID: "+simulation.getUuid());
        List<CarPosition> batch = new ArrayList<>();
        System.out.println(simulation.getCars().size());

        for(int i = 0; i<1000; i++){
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

    public void runTestSimulationFromId(UUID uuid){
        StreetModel model = modelBuilder.buildFromFileWithUUID(uuid);
        System.out.println(model.getNodes().size());
        SimulationEngine simulation = null;

        try {
            simulation = new SimulationEngine(uuid, model.getNodes(),
                    1.0, 100, 1.0);
        } catch (FactoryException e){
            e.printStackTrace();
        }

        System.out.println("UUID: "+simulation.getUuid());
        List<CarPosition> carBatch = new ArrayList<>();
        List<TrafficLightState> lightBatch = new ArrayList<>();
        System.out.println(simulation.getCars().size());

        for(int i = 0; i<1000; i++){
            simulation.updateSimulation();
            carBatch.addAll(simulation.getSnapshot(i));
            lightBatch.addAll(simulation.getLightsSnapshot(i));
//            System.out.println(batch.size());
            if(carBatch.size()>1000){
                carPositionJdbcRepository.batchInsert(carBatch);
                carBatch.clear();
            }
            if(lightBatch.size()>1000){
                System.out.println("hallo");
                lightBatch.clear();
            }

        }
        if(!carBatch.isEmpty()){
            carPositionJdbcRepository.batchInsert(carBatch);
        }
        carBatch.clear();
    }
}
