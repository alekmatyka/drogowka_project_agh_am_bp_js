package util;

import DataModel.JunctionNode;
import DataModel.LightArrivals;
import DataModel.trafficResolvers.DefinedDirectionPhaseData;
import DataModel.trafficResolvers.DefinedDirectionsTrafficResolver;
import DataModel.trafficResolvers.TrafficResolverType;

import javax.naming.InsufficientResourcesException;
import java.util.*;
import java.util.stream.Collectors;

public class WebsterCalculator {

    private static final double SATURATION_FLOW = 0.35;
    private static final int LOST_TIME_PER_PHASE = 2;
    private static final int MIN_GREEN = 5;
    private static final double MAX_LOAD = 0.9;
    private static final int MAX_LIGHT_CYCLE = 120;
    public static void applyWebster(Set<JunctionNode> nodes, List<LightArrivals> arrivals, int ticks){

        Map<String, Map<Integer,Integer>> lightArrivals = new HashMap<>();
        for(LightArrivals arrival:arrivals){
            lightArrivals.put(arrival.id(), arrival.arrivals());
        }

        Map<String, DefinedDirectionsTrafficResolver> trafficLights = new HashMap<>();
        for(JunctionNode node: nodes){
            if (node.getLightId() != null){
                if(node.getTrafficResolver().getType() == TrafficResolverType.LIGHTS_MULTI_DIRECTION){
                    DefinedDirectionsTrafficResolver resolver = (DefinedDirectionsTrafficResolver) node.getTrafficResolver();
                    if(!resolver.isGroup())
                        trafficLights.put(node.getLightId(), resolver);
                }
            }
        }

        for(String lightId: trafficLights.keySet()){
            List<Double> phasesFlows = calculatePhasesFlow(trafficLights.get(lightId), lightArrivals.get(lightId), ticks);
            List<Integer> newDurations = new ArrayList<>();

            double lostTime = phasesFlows.size() * LOST_TIME_PER_PHASE;
            List<Double> ratios = phasesFlows.stream().map(flow -> flow/SATURATION_FLOW).toList();
            double load = ratios.stream().mapToDouble(Double::doubleValue).sum();
            boolean saturated = load >= MAX_LOAD;

            double webster = saturated ? MAX_LIGHT_CYCLE : Math.min(MAX_LIGHT_CYCLE, (1.5*lostTime +5)/(1-load));

            double effectiveGreen = webster - lostTime;
            List<Integer> minGreens = phasesFlows.stream().map(flow -> flow>0 ? MIN_GREEN : 0).toList();
            List<Double> greens = new ArrayList<>();
            for(int i=0;i<ratios.size();i++){
                double ratio = ratios.get(i);
                greens.add(Math.max(minGreens.get(i), load > 0 ? effectiveGreen * ratio / load : effectiveGreen / phasesFlows.size()));
            }

            double greensSum = greens.stream().mapToDouble(Double::doubleValue).sum();
            double minGreensSum = minGreens.stream().map(i -> (double) i).mapToDouble(Double::doubleValue).sum();

            double aboveMin = greensSum - minGreensSum;
            double room = Math.max(0, MAX_LIGHT_CYCLE - lostTime - minGreensSum);
            double scale = aboveMin > room ? room / aboveMin : 1;

            for(int i=0;i<phasesFlows.size();i++){
                int newDuration =(int) (minGreens.get(i) + Math.floor((greens.get(i)-minGreens.get(i))*scale) + LOST_TIME_PER_PHASE);
                trafficLights.get(lightId).changePhaseDuration(i,newDuration);
            }
        }
    }

    private static List<Double> calculatePhasesFlow(DefinedDirectionsTrafficResolver light, Map<Integer,Integer> arrivals, int ticks){
        List<Double> phasesFlows = light.getPhases().stream()
                .map(phaseData -> calculatePhaseFlow(phaseData,arrivals,ticks))
                .toList();

        return phasesFlows;
    }

    private static double calculatePhaseFlow(DefinedDirectionPhaseData phase, Map<Integer,Integer> arrivals, int ticks){
        List<Integer> pass = phase.pass();
        double maxFlow = pass.stream()
                .map(dir -> arrivals.get(dir).doubleValue()/ticks)
                .max(Double::compareTo)
                .orElseThrow();

        return Math.max(maxFlow,0.0);
    }
}
