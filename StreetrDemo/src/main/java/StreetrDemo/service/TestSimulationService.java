package StreetrDemo.service;

import DataModel.*;
import DataModel.trafficResolvers.DefinedDirectionPhaseData;
import DataModel.trafficResolvers.DefinedDirectionsTrafficResolver;
import DataModel.trafficResolvers.TrafficResolverType;
import SimulationBackend.SimulationEngine;
import StreetrDemo.Repo.CarPositionJdbcRepository;
import StreetrDemo.Repo.TrafficLightStateJdbcRepository;
import com.fasterxml.jackson.core.JsonFactory;
import com.fasterxml.jackson.core.JsonGenerator;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.geotools.api.referencing.FactoryException;
import org.springframework.stereotype.Service;
import util.OptimalParameters;
import util.SimulationParameters;
import util.StreetModelBuilder;
import util.WebsterCalculator;

import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.*;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.stream.Collectors;

@Service
public class TestSimulationService {
    private final CarPositionJdbcRepository carPositionJdbcRepository;
    private final TrafficLightStateJdbcRepository lightStateJdbcRepository;
    private StreetModelBuilder modelBuilder;
    private LightsCalculator lightsCalculator;


    public TestSimulationService(CarPositionJdbcRepository carPositionJdbcRepository, TrafficLightStateJdbcRepository lightStateJdbcRepository) {
        this.carPositionJdbcRepository = carPositionJdbcRepository;
        this.lightStateJdbcRepository = lightStateJdbcRepository;
        try {
            this.modelBuilder = new StreetModelBuilder();
        } catch (FactoryException e) {
            throw new RuntimeException(e);
        }
    }


    public UUID runTestSimulation(){

        StreetModel model = modelBuilder.buildFromFile("mogilskie_groups.geojson");
        System.out.println(model.getNodes().size());
        SimulationEngine simulation = null;

        try {
             simulation = new SimulationEngine(UUID.randomUUID(), model,
                     0.1, 100, 1.0);
        } catch (FactoryException e){
            e.printStackTrace();
            return null;
        }

        System.out.println("UUID: "+simulation.getUuid());
        List<CarPosition> carBatch = new ArrayList<>();
        System.out.println(simulation.getCars().size());

        for(int i = 0; i<1000; i++){
            simulation.updateSimulation();
            carBatch.addAll(simulation.getSnapshot(i));
//            System.out.println(carBatch.size());
            if(carBatch.size()>1000){
                carPositionJdbcRepository.batchInsert(carBatch);
                carBatch.clear();
            }

        }
        if(!carBatch.isEmpty()){
            carPositionJdbcRepository.batchInsert(carBatch);
        }
        carBatch.clear();

        return simulation.getUuid();
    }

    public List<LightArrivals> runTestSimulationFromId(UUID uuid, double spawnRate, int maxVehicles){
        boolean globalOpt = true; //TODO Testowo tylko trzeba dodać jako parametr funkcji
        double dropout = 0.75;
        int sampleSize = 100;
        int MaxTicks = (int)(1000 *(1-dropout));

        if (!globalOpt) {
            StreetModel model = modelBuilder.buildFromFileWithUUID(uuid);
            System.out.println(model.getNodes().size());
            SimulationEngine simulation = null;

            try {
                simulation = new SimulationEngine(uuid, model,
                        spawnRate, maxVehicles, 1.0);
            } catch (FactoryException e) {
                e.printStackTrace();
                return List.of();
            }

            System.out.println("UUID: " + simulation.getUuid());
            List<CarPosition> carBatch = new ArrayList<>();
            List<TrafficLightState> lightBatch = new ArrayList<>();
            System.out.println(simulation.getCars().size());

            for (int i = 0; i < 1000; i++) {
                if (i % 100 == 0) System.out.println("tick: " + i);
                simulation.updateSimulation();
                //TODO tutaj dodać zapis średniej prędkości pojzdów (simulation.getAverageVelocity)
                carBatch.addAll(simulation.getSnapshot(i));
                lightBatch.addAll(simulation.getLightsSnapshot(i));
//            System.out.println(batch.size());
                if (carBatch.size() > 1000) {
                    carPositionJdbcRepository.batchInsert(carBatch);
                    carBatch.clear();
                }
                if (lightBatch.size() > 1000) {
                    lightStateJdbcRepository.batchInsert(lightBatch);
                    lightBatch.clear();
                }

            }
            if (!carBatch.isEmpty()) {
                carPositionJdbcRepository.batchInsert(carBatch);
            }
            if (!lightBatch.isEmpty())
                lightStateJdbcRepository.batchInsert(lightBatch);
            carBatch.clear();
            lightBatch.clear();
            return simulation.getLightArrivals();
        } else {
            //TODO zbudowanie osobnego modelu dla kalkulatora
            //initial simulation
            StreetModel model = modelBuilder.buildFromFileWithUUID(uuid);
            SimulationEngine simulation = null;
            try {
                simulation = new SimulationEngine(uuid, model,
                        spawnRate, maxVehicles, 1.0);
            } catch (FactoryException e) {
                e.printStackTrace();
                return List.of();
            }

            List<OptimalParameters> parameters = new ArrayList<>();

            for (int i = 0; i < 1000; i++) {
                if (i % 100 == 0) System.out.println("tick: " + i);
                simulation.updateSimulation();
                if (i!= 1 && i % simulation.getThroughputTime() == 1){
                    double averageSpeed = simulation.getAverageVelocity();
                    int passesSum = simulation.getPassesSum();
                    int waitingSum = simulation.getThroughputSum();
                    parameters.add(new OptimalParameters(averageSpeed, passesSum, waitingSum));
                }
            }
            List<LightArrivals> arrivals = simulation.getLightArrivals();

            WebsterCalculator.applyWebster(new HashSet<JunctionNode>(model.getNodes()),arrivals, 1000);

            //światła -> mapa (id światła -> lista przeszukiwanych parametrów faz)
            Map<String, List<List<DefinedDirectionPhaseData>>> randomLightSearchParameters = new HashMap<>();
            for(JunctionNode node: model.getNodes()){
                if (node.getLightId() != null){
                    if(node.getTrafficResolver().getType() == TrafficResolverType.LIGHTS_MULTI_DIRECTION){
                        DefinedDirectionsTrafficResolver resolver = (DefinedDirectionsTrafficResolver) node.getTrafficResolver();
                        if(!resolver.isGroup()) {
                            System.out.println(node.getLightId());
                            List<List<DefinedDirectionPhaseData>> lightSearchParameters =
                                    LightsCalculator.augmentData(resolver.getPhases(), sampleSize);
                            randomLightSearchParameters.put(node.getLightId(),lightSearchParameters);

                        }
                    }
                }
            }

            OptimalParameters average = new OptimalParameters(
                    parameters.stream()
                            .mapToDouble(OptimalParameters::averageSpeed)
                            .average()
                            .orElse(0.0),

                    (int) parameters.stream()
                            .mapToInt(OptimalParameters::passesSum)
                            .average()
                            .orElse(0.0),

                    (int) parameters.stream()
                            .mapToInt(OptimalParameters::waitingSum)
                            .average()
                            .orElse(0.0)
            );

            double baseOptimalValue = verySmartEquation(average);

            ExecutorService executor = Executors.newFixedThreadPool(sampleSize);

            List<SimulationParameters> simulations = new ArrayList<>();

            for (int i = 0; i < sampleSize; i++) {
                System.out.println("testing #"+i);

                StreetModel modelSim = modelBuilder.buildFromFileWithUUID(uuid);
                //podstaw parametry świateł
                modelSim.applyPhases(randomLightSearchParameters,i);

                Future<OptimalParameters> future = executor.submit(() -> {

                    SimulationEngine simulationPrim = new SimulationEngine(
                            uuid, modelSim, spawnRate, maxVehicles, 1.0
                    );

                    List<OptimalParameters> parametersSim = new ArrayList<>();
                    for (int j = 0; j < MaxTicks; j++) {
                        simulationPrim.updateSimulation();

                        if (j != 1 && j % simulationPrim.getThroughputTime() == 1) {
                            parametersSim.add(new OptimalParameters(
                                    simulationPrim.getAverageVelocity(),
                                    simulationPrim.getPassesSum(),
                                    simulationPrim.getThroughputSum()
                            ));
                        }
                    }

                    return new OptimalParameters(
                            parametersSim.stream().mapToDouble(OptimalParameters::averageSpeed)
                                    .average().orElse(0.0),
                            (int) parametersSim.stream().mapToInt(OptimalParameters::passesSum)
                                    .average().orElse(0.0),
                            (int) parametersSim.stream().mapToInt(OptimalParameters::waitingSum)
                                    .average().orElse(0.0)
                    );
                });

                simulations.add(new SimulationParameters(future, i));
            }
            executor.shutdown();

            SimulationParameters bestSimulation = null;
            System.out.println("WARTOŚĆ BAZOWEJ: " + baseOptimalValue);
            double bestScore = baseOptimalValue;
            boolean base = true;
            int cnt = 0;
            try {
                for (SimulationParameters sim : simulations) {
                    OptimalParameters result = sim.parameters().get();
                    double score = verySmartEquation(result);
                    System.out.println("SCORE: " + score + " SIMULATION: " + cnt);
                    cnt += 1;

                    if (score > bestScore) {
                        bestScore = score;
                        bestSimulation = sim;
                        base = false;
                    }
                }
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new RuntimeException("Error");
            } catch (ExecutionException e) {
                throw new RuntimeException("Error");
            }
            //TODO Tutaj wybrać bazową i jej model, jeżeli wygrała i ją uruchomić normlanie
            System.out.println("BEST SCORE <333333333333333333: " + bestScore);

            StreetModel bestModel = modelBuilder.buildFromFileWithUUID(uuid);
            if (!base){
                bestModel.applyPhases(randomLightSearchParameters, bestSimulation.indexOfParameters());
                System.out.println("BETTER FOUND: "+bestSimulation.indexOfParameters());
            }
            System.out.println(bestModel.getNodes().size());
            SimulationEngine bestestSimulation = null;

            try {
                bestestSimulation = new SimulationEngine(uuid, bestModel,
                        spawnRate, maxVehicles, 1.0);
            } catch (FactoryException e) {
                e.printStackTrace();
                return List.of();
            }

            System.out.println("UUID: " + simulation.getUuid());
            List<CarPosition> carBatch = new ArrayList<>();
            List<TrafficLightState> lightBatch = new ArrayList<>();
            System.out.println(bestestSimulation.getCars().size());

            for (int i = 0; i < 1000; i++) {
                if (i % 100 == 0) System.out.println("tick: " + i);
                bestestSimulation.updateSimulation();
                //TODO tutaj dodać zapis średniej prędkości pojzdów (simulation.getAverageVelocity)
                carBatch.addAll(bestestSimulation.getSnapshot(i));
                lightBatch.addAll(bestestSimulation.getLightsSnapshot(i));
//            System.out.println(batch.size());
                if (carBatch.size() > 1000) {
                    carPositionJdbcRepository.batchInsert(carBatch);
                    carBatch.clear();
                }
                if (lightBatch.size() > 1000) {
                    lightStateJdbcRepository.batchInsert(lightBatch);
                    lightBatch.clear();
                }

            }
            if (!carBatch.isEmpty()) {
                carPositionJdbcRepository.batchInsert(carBatch);
            }
            if (!lightBatch.isEmpty())
                lightStateJdbcRepository.batchInsert(lightBatch);
            carBatch.clear();
            lightBatch.clear();

            System.out.println("PARAMETRY");
            if (bestSimulation != null) {
                for(String lightId: randomLightSearchParameters.keySet()){
                    System.out.println(lightId);
                    System.out.println(randomLightSearchParameters.get(lightId).get(bestSimulation.indexOfParameters()));
                }
            } else {
                System.out.println("UŻYTO SYMULACJI BAZOWEJ");
            }


            return bestestSimulation.getLightArrivals();
            ///END TODO
        }
    }

    private double verySmartEquation(OptimalParameters parameters){
        double speed = Math.log1p(parameters.averageSpeed()) / Math.log1p(50);
        double passes = parameters.passesSum() / 100.0;
        double waits = parameters.waitingSum() / 100.0;

        return 0.5 * speed + 0.3 * passes - 0.2 * Math.pow(waits, 2);
    }

    public List<LightArrivals> sampleRoutesFromId(UUID uuid, double spawnRate, int at, int ticks) throws FactoryException {
        StreetModel model = modelBuilder.buildFromFileWithUUID(uuid);
        SimulationEngine simulation = new SimulationEngine(uuid, model, spawnRate, 0, 1.0);
        return simulation.sampleArrivals(at, ticks);
    }

    public UUID runSimulationFromIdPreprocessed(UUID uuid, double spawnRate, int maxVehicles, JsonNode options){

        //zbuduj model
        StreetModel model = modelBuilder.buildFromPreprocessedFileWithUUID(uuid,options);
        //zapisz opcje pod uuid symulacji
        UUID simulationID = UUID.randomUUID();

        Path outputDir = Paths.get("options");
        try{
            Files.createDirectories(outputDir);
        } catch (IOException e) {
            throw new RuntimeException(e);
        }

        Path outputFile = outputDir.resolve(
                "options-" + simulationID + ".json"
        );
        ObjectMapper mapper = new ObjectMapper();

        try (OutputStream os = new FileOutputStream(outputFile.toFile());
             JsonGenerator gen = mapper.getFactory().createGenerator(os)){
            gen.useDefaultPrettyPrinter();
            gen.writeStartObject();
            gen.writeStringField("dataUUID",uuid.toString());
            gen.writeFieldName("options");
            gen.writeTree(options);

            gen.writeEndObject();
        } catch (Exception e) {
            throw new RuntimeException(e);
        }finally {
            System.out.println("Options saved");
        }

        SimulationEngine simulation = null;

        try {
            simulation = new SimulationEngine(simulationID, model,
                    spawnRate, maxVehicles, 1.0);
        } catch (FactoryException e){
            throw new RuntimeException(e);
        }

        System.out.println("UUID: "+simulation.getUuid());
        List<CarPosition> carBatch = new ArrayList<>();
        List<TrafficLightState> lightBatch = new ArrayList<>();
        System.out.println(simulation.getCars().size());

        for(int i = 0; i<1000; i++){
            if(i%100 == 0) System.out.println("tick: "+i);
            simulation.updateSimulation();
            //TODO tutaj dodać zapis średniej prędkości pojzdów (simulation.getAverageVelocity)
            carBatch.addAll(simulation.getSnapshot(i));
            lightBatch.addAll(simulation.getLightsSnapshot(i));
//            System.out.println(batch.size());
            if(carBatch.size()>1000){
                carPositionJdbcRepository.batchInsert(carBatch);
                carBatch.clear();
            }
            if(lightBatch.size()>1000){
                lightStateJdbcRepository.batchInsert(lightBatch);
                lightBatch.clear();
            }

        }
        if(!carBatch.isEmpty()){
            carPositionJdbcRepository.batchInsert(carBatch);
        }
        if (!lightBatch.isEmpty())
            lightStateJdbcRepository.batchInsert(lightBatch);
        carBatch.clear();
        lightBatch.clear();

        return simulationID;
    }
}
