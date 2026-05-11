package SimulationBackend;

import DataModel.JunctionNode;

import java.util.*;

public class PathCalculation {
    List<JunctionNode> G;
    double variantChance;
    Random rand = new Random();

    public  PathCalculation(List<JunctionNode> nodes, double chance) {
        this.G = nodes;
        this.variantChance = chance;
    }

    private double estimateDistance(JunctionNode a, JunctionNode b) {
        double dx = a.getCoordinate().getX() - b.getCoordinate().getX();
        double dy = a.getCoordinate().getY() - b.getCoordinate().getY();
        return Math.sqrt(dx * dx + dy * dy);
    }

    public ArrayList<JunctionNode> CalculatePath(JunctionNode start, JunctionNode end){
        double chance = rand.nextDouble();
        double x;
        if (chance > variantChance) {
            x = 0;
        } else {
            x = 1;
        }
        Map<JunctionNode, Double> distances = new HashMap<>(); // "długości do danego"
        Map<JunctionNode, Double> estimatedTotalDistances = new HashMap<>();
        Map<JunctionNode, JunctionNode> parents = new HashMap<>();


        PriorityQueue<JunctionNode> unvisited = new PriorityQueue<>(
                Comparator.comparingDouble(n -> estimatedTotalDistances.getOrDefault(n, Double.MAX_VALUE))
        );

        for (JunctionNode n : G) {
            distances.put(n, Double.MAX_VALUE);
            estimatedTotalDistances.put(n, Double.MAX_VALUE);
        }

        distances.put(start, 0.0);
        estimatedTotalDistances.put(start, estimateDistance(start, end));
        unvisited.add(start);

        while (!unvisited.isEmpty()) {
            JunctionNode current = unvisited.poll();

            if (current.equals(end)) break;

            for (JunctionNode neighbor : current.getOutgoingNodes()) {
                double weight;
                if (x == 0) {
                    weight = current.getStreetsMap().get(neighbor).getLength();
                } else {
                    weight = current.getStreetsMap().get(neighbor).getLength();
                }
                double newDist = distances.get(current) + weight;

                if (newDist < distances.get(neighbor)) {
                    distances.put(neighbor, newDist);
                    estimatedTotalDistances.put(neighbor, newDist + estimateDistance(neighbor, end));
                    parents.put(neighbor, current);
                    unvisited.remove(neighbor);
                    unvisited.add(neighbor);
                }
            }
        }

        // odtworzenie ścieżki
        ArrayList<JunctionNode> path = new ArrayList<>();
        JunctionNode temp = end;

        while (temp != null) {
            path.add(temp);
            temp = parents.get(temp);
        }
        Collections.reverse(path);

        // Jeśli pierwszy element to nie start, znaczy że drogi nie ma
        if (path.isEmpty() || !path.get(0).equals(start)) {
            return new ArrayList<>();
        }

        return path;
    }
}


